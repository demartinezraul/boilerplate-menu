// k6 load test for the menu API. Run through bench/run.sh.
//   MODE=get    GET /api/v1/menu in a loop
//   MODE=write  POST a child under an existing item, then DELETE it (the dataset size stays the same)
import { check, fail } from 'k6'
import exec from 'k6/execution'
import http from 'k6/http'

const BASE_URL = __ENV.BASE_URL || 'http://api-bench:8001'
const MODE = __ENV.MODE || 'get'
const VUS = Number(__ENV.VUS || 10)
const DURATION = __ENV.DURATION || '30s'
const EXPECTED_ITEMS = Number(__ENV.EXPECTED_ITEMS || 0)
const WARMUP_REQUESTS = Number(__ENV.WARMUP_REQUESTS || 5)
const MENU_URL = `${BASE_URL}/api/v1/menu`

const MEASURE = { phase: 'measure' }
const ENDPOINTS = {
  get: ['GET /api/v1/menu'],
  write: ['POST /api/v1/menu', 'DELETE /api/v1/menu/:id'],
}[MODE]
if (!ENDPOINTS) throw new Error(`unknown MODE ${MODE}`)

export const options = {
  discardResponseBodies: true,
  setupTimeout: '10m',
  scenarios: {
    measure: {
      executor: 'constant-vus',
      vus: VUS,
      duration: DURATION,
      exec: MODE,
      gracefulStop: '5m',
    },
  },
  // Thresholds on the phase:measure submetrics keep the setup requests out of the summary.
  thresholds: Object.assign(
    {
      'http_req_duration{phase:measure}': ['max>=0'],
      'http_reqs{phase:measure}': ['count>0'],
      'http_req_failed{phase:measure}': ['rate==0'],
      'checks{phase:measure}': ['rate==1'],
      data_received: ['count>0'],
    },
    ...ENDPOINTS.map(name => ({ [`http_req_duration{name:${name}}`]: ['max>=0'] })),
  ),
  summaryTrendStats: ['min', 'med', 'p(95)', 'p(99)', 'max', 'avg', 'count'],
}

// Downloads the tree once, checks its shape and item count, warms the server up
// and hands the expected body size and some existing ids to every VU.
export function setup() {
  const response = http.get(MENU_URL, { responseType: 'text', timeout: '10m' })
  if (response.status !== 200) fail(`setup GET returned ${response.status}`)

  const body = response.body
  const ids = body.match(/"id":"[0-9a-f]{24}"/g) || []
  const names = body.split('"name":').length - 1
  if (!body.startsWith('[') || !body.endsWith(']')) fail('body is not a JSON array')
  if (ids.length !== names) fail(`${ids.length} ids but ${names} names`)
  if (EXPECTED_ITEMS && ids.length !== EXPECTED_ITEMS) {
    fail(`expected ${EXPECTED_ITEMS} items, got ${ids.length}`)
  }

  for (let i = 0; i < WARMUP_REQUESTS; i++) http.get(MENU_URL, { timeout: '10m' })

  return {
    bytes: response.headers['Content-Length'],
    items: ids.length,
    parents: ids.slice(0, 1000).map(match => match.slice(6, 30)),
    runId: Date.now().toString(36),
  }
}

export function get(data) {
  const response = http.get(MENU_URL, {
    tags: { ...MEASURE, name: 'GET /api/v1/menu' },
    timeout: '10m',
  })
  check(
    response,
    {
      'status is 200': r => r.status === 200,
      'body has the size validated in setup': r =>
        r.headers['Content-Length'] === data.bytes,
    },
    MEASURE,
  )
}

export function write(data) {
  const relatedId = data.parents[Math.floor(Math.random() * data.parents.length)]
  const name = `bench ${data.runId} ${exec.vu.idInTest}-${exec.vu.iterationInScenario}`
  const created = http.post(MENU_URL, JSON.stringify({ name, relatedId }), {
    headers: { 'Content-Type': 'application/json' },
    responseType: 'text',
    tags: { ...MEASURE, name: 'POST /api/v1/menu' },
  })
  const createdOk = check(created, { 'POST returns 201': r => r.status === 201 }, MEASURE)
  if (!createdOk) return

  const { id } = JSON.parse(created.body)
  const deleted = http.del(`${MENU_URL}/${id}`, null, {
    responseType: 'text',
    tags: { ...MEASURE, name: 'DELETE /api/v1/menu/:id' },
  })
  check(
    deleted,
    {
      'DELETE returns 200 with the id': r =>
        r.status === 200 && JSON.parse(r.body).id === id,
    },
    MEASURE,
  )
}

export function handleSummary(summary) {
  const out = { stdout: textSummary(summary) }
  if (__ENV.SUMMARY_FILE) out[__ENV.SUMMARY_FILE] = JSON.stringify(summary, null, 2)
  return out
}

function textSummary({ metrics }) {
  const value = (name, stat) => metrics[name] && metrics[name].values[stat]
  const lines = [
    `mode=${MODE} vus=${VUS} duration=${DURATION} items=${EXPECTED_ITEMS || '?'}`,
  ]
  for (const name of ENDPOINTS) {
    const key = `http_req_duration{name:${name}}`
    lines.push(
      `${name}: med=${fmt(value(key, 'med'))} p95=${fmt(value(key, 'p(95)'))} p99=${fmt(value(key, 'p(99)'))} max=${fmt(value(key, 'max'))} ms`,
    )
  }
  // k6's own rate divides by a run time that includes setup. Every VU loops with no
  // pause, so the measured window is the summed iteration time divided by the VUs.
  const reqs = value('http_reqs{phase:measure}', 'count')
  const windowSeconds =
    (value('iteration_duration', 'avg') * value('iteration_duration', 'count')) /
    VUS /
    1000
  lines.push(
    `requests=${reqs} rate=${fmt(reqs / windowSeconds)}/s failed=${value('http_req_failed{phase:measure}', 'passes')} checks=${fmt(value('checks{phase:measure}', 'rate'))} received=${value('data_received', 'count')} B (includes setup and warm-up)`,
  )
  return lines.join('\n') + '\n'
}

function fmt(n) {
  return n === undefined ? '-' : Number(n).toFixed(2)
}
