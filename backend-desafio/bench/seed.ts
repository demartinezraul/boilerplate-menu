import mongoose, { Types } from 'mongoose'
import Menu from '../src/models/menu'

const BATCH_SIZE = 10_000
const ROOTS = 10

// parents[i] is the index of item i's parent, or -1 for a root. Parents always
// come before their children, so ObjectIds generated in index order sort the
// same way the API would have created them.
type Shape = (size: number) => Int32Array

const shapes: Record<string, Shape> = {
  // Two levels: 10 roots, every other item a direct child of one of them.
  wide: size => Int32Array.from({ length: size }, (_, i) => (i < ROOTS ? -1 : i % ROOTS)),
  // One chain: depth equals size.
  deep: size => Int32Array.from({ length: size }, (_, i) => i - 1),
  // Every item is a root.
  'multi-root': size => new Int32Array(size).fill(-1),
  // 10 roots, filled breadth-first with 5 to 20 children per item.
  mixed: size => {
    const random = mulberry32(42)
    const parents = new Int32Array(size).fill(-1)
    let next = Math.min(ROOTS, size)
    for (let parent = 0; next < size; parent++) {
      const children = 5 + Math.floor(random() * 16)
      for (let c = 0; c < children && next < size; c++) parents[next++] = parent
    }
    return parents
  },
}

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function describe(parents: Int32Array) {
  const depth = new Int32Array(parents.length)
  const children = new Int32Array(parents.length)
  let roots = 0
  for (let i = 0; i < parents.length; i++) {
    const parent = parents[i]
    if (parent === -1) {
      roots++
      depth[i] = 1
      continue
    }
    depth[i] = depth[parent] + 1
    children[parent]++
  }
  return {
    roots,
    maxDepth: depth.reduce((a, b) => Math.max(a, b), 0),
    maxChildren: children.reduce((a, b) => Math.max(a, b), 0),
    children,
  }
}

async function seed(shapeName: string, size: number) {
  const shape = shapes[shapeName]
  if (!shape || !Number.isInteger(size) || size < 1) {
    throw new Error(`usage: seed.ts <${Object.keys(shapes).join('|')}> <size>`)
  }

  const { MONGO_URL } = process.env
  if (!MONGO_URL) throw new Error('MONGO_URL environment variable is required')
  await mongoose.connect(MONGO_URL)
  const dbName = mongoose.connection.db!.databaseName
  if (!dbName.endsWith('_bench')) {
    throw new Error(
      `refusing to seed "${dbName}": the database name must end with _bench`,
    )
  }

  const parents = shape(size)
  const { children, ...stats } = describe(parents)
  const ids = Array.from({ length: size }, () => new Types.ObjectId())

  await Menu.init()
  await Menu.collection.drop()
  const started = performance.now()
  for (let start = 0; start < size; start += BATCH_SIZE) {
    const batch = []
    for (let i = start; i < Math.min(start + BATCH_SIZE, size); i++) {
      batch.push({
        _id: ids[i],
        name: `Menu item ${i + 1}`,
        relatedId: parents[i] === -1 ? null : ids[parents[i]],
        childrenCount: children[i],
      })
    }
    await Menu.insertMany(batch)
  }
  await Menu.createIndexes()

  const indexes = (await Menu.collection.indexes()).map(index => index.name)
  const count = await Menu.countDocuments()
  console.log(
    JSON.stringify({
      db: dbName,
      shape: shapeName,
      size,
      count,
      ...stats,
      indexes,
      seedSeconds: Number(((performance.now() - started) / 1000).toFixed(1)),
    }),
  )
  if (count !== size) throw new Error(`expected ${size} documents, found ${count}`)
}

seed(process.argv[2], Number(process.argv[3]))
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => mongoose.disconnect())
