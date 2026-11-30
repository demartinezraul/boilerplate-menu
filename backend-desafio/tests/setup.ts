import mongoose from 'mongoose'
import { afterAll, beforeAll, beforeEach } from 'vitest'
import Menu from '../src/models/menu'

beforeAll(async () => {
  const { MONGO_URL } = process.env
  if (!MONGO_URL) throw new Error('MONGO_URL environment variable is required')

  await mongoose.connect(MONGO_URL, { dbName: 'menu_test' })
  await Menu.init()
})

beforeEach(async () => {
  await Menu.deleteMany({})
})

afterAll(async () => {
  await mongoose.disconnect()
})
