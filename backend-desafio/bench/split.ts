// Times each phase of GET /api/v1/menu in-process, outside HTTP. The numbers
// explain where the request time goes; they are not request latency.
import mongoose from 'mongoose'
import Menu from '../src/models/menu'
import { buildMenuTree } from '../src/services/menu'

// The same weak ETag generator Express applies to every res.json body.
const { wetag } = require('express/lib/utils') as {
  wetag: (body: string, encoding: string) => string
}

const ITERATIONS = Number(process.argv[2] ?? 5)

type Phase = 'fetch' | 'build' | 'stringify' | 'etag'

async function measureOnce() {
  const times = {} as Record<Phase, number>
  let mark = performance.now()
  const lap = (phase: Phase) => {
    const now = performance.now()
    times[phase] = now - mark
    mark = now
  }

  const items = await Menu.find({}, { name: 1, relatedId: 1 }).sort({ _id: 1 }).lean()
  lap('fetch')
  const tree = buildMenuTree(items)
  lap('build')
  const body = JSON.stringify(tree)
  lap('stringify')
  wetag(body, 'utf8')
  lap('etag')

  return { times, items: items.length, bytes: Buffer.byteLength(body) }
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

async function main() {
  const { MONGO_URL } = process.env
  if (!MONGO_URL) throw new Error('MONGO_URL environment variable is required')
  await mongoose.connect(MONGO_URL)

  await measureOnce()
  const runs: Awaited<ReturnType<typeof measureOnce>>[] = []
  for (let i = 0; i < ITERATIONS; i++) runs.push(await measureOnce())

  const phases: Phase[] = ['fetch', 'build', 'stringify', 'etag']
  const summary = Object.fromEntries(
    phases.map(phase => {
      const values = runs.map(run => run.times[phase])
      return [
        phase,
        {
          medianMs: Number(median(values).toFixed(1)),
          minMs: Number(Math.min(...values).toFixed(1)),
          maxMs: Number(Math.max(...values).toFixed(1)),
        },
      ]
    }),
  )
  const totalMs = phases.reduce((sum, phase) => sum + summary[phase].medianMs, 0)
  console.log(
    JSON.stringify({
      db: mongoose.connection.db!.databaseName,
      items: runs[0].items,
      bytes: runs[0].bytes,
      iterations: ITERATIONS,
      phases: summary,
      totalMedianMs: Number(totalMs.toFixed(1)),
      heapUsedMB: Math.round(process.memoryUsage().heapUsed / 2 ** 20),
    }),
  )
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => mongoose.disconnect())
