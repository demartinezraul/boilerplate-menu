// Prints one Markdown table row per results/<label> folder written by run.sh.
//   docker compose --profile bench run --rm api-bench npx tsx bench/report.ts [label-prefix]
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const RESULTS = join(__dirname, 'results')
const prefix = process.argv[2] ?? ''

type Values = Record<string, number>
type Summary = {
  metrics: Record<string, { values: Values }>
  setup_data?: { bytes: string; items: number }
  state: { testRunDurationMs: number }
}

function containerStats(text: string, name: string) {
  const line = text.split('\n').find(l => l.startsWith(name)) ?? ''
  const field = (key: string) => line.match(new RegExp(`${key}=(\\d+)`))?.[1] ?? '-'
  return {
    cpuMedian: field('cpu_median'),
    cpuMax: field('cpu_max'),
    memMax: field('mem_max'),
  }
}

// Every VU loops with no pause, so the measured window is the summed iteration
// time divided by the VUs. k6's own rate also counts the setup time.
function requestRate(count: number, iteration: Values, vus: number) {
  const windowSeconds = (iteration.avg * iteration.count) / vus / 1000
  return (count / windowSeconds).toFixed(count / windowSeconds < 10 ? 2 : 0)
}

const ms = (n: number | undefined) =>
  n === undefined ? '-' : n < 10 ? n.toFixed(2) : n.toFixed(0)

console.log(
  '| run | items | body bytes | VUs | requests | p50 ms | p95 ms | p99 ms | req/s | failed | checks | api CPU med/max % | api mem max MiB | mongo CPU med % | k6 CPU med % | explain ms |',
)
console.log('|' + ' --- |'.repeat(16))
for (const label of readdirSync(RESULTS)
  .filter(l => l.startsWith(prefix))
  .sort()) {
  const dir = join(RESULTS, label)
  if (!existsSync(join(dir, 'k6.json'))) continue
  const summary: Summary = JSON.parse(readFileSync(join(dir, 'k6.json'), 'utf8'))
  const metric = (name: string) => summary.metrics[name]?.values ?? {}
  const duration = metric('http_req_duration{phase:measure}')
  const reqs = metric('http_reqs{phase:measure}')
  const stats = readFileSync(join(dir, 'stats-summary.txt'), 'utf8')
  const api = containerStats(stats, 'boilerplate-api-bench')
  const mongo = containerStats(stats, 'boilerplate-mongo')
  const k6 = containerStats(stats, 'menu-bench-k6')
  const explain = existsSync(join(dir, 'explain.json'))
    ? JSON.parse(readFileSync(join(dir, 'explain.json'), 'utf8')).executionTimeMillis
    : '-'
  const vus = label.match(/vus(\d+)/)?.[1] ?? '-'
  console.log(
    `| ${label} | ${summary.setup_data?.items ?? '-'} | ${summary.setup_data?.bytes ?? '-'} | ${vus} | ${reqs.count} | ${ms(duration.med)} | ${ms(duration['p(95)'])} | ${ms(duration['p(99)'])} | ${requestRate(reqs.count, metric('iteration_duration'), Number(vus))} | ${metric('http_req_failed{phase:measure}').passes} | ${metric('checks{phase:measure}').rate} | ${api.cpuMedian}/${api.cpuMax} | ${api.memMax} | ${mongo.cpuMedian} | ${k6.cpuMedian} | ${explain} |`,
  )
}
