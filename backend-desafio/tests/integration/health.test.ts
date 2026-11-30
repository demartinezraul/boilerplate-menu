import mongoose from 'mongoose'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import app from '../../src/app'

describe('GET /health', () => {
  it('returns 200 when MongoDB answers', async () => {
    const response = await request(app).get('/health')

    expect(response.status).toBe(200)
    expect(response.body).toStrictEqual({ status: 'ok', mongo: 'up' })
  })

  it('returns 503 when MongoDB is disconnected', async () => {
    await mongoose.disconnect()
    try {
      const response = await request(app).get('/health')

      expect(response.status).toBe(503)
      expect(response.body).toStrictEqual({ status: 'error', mongo: 'down' })
    } finally {
      await mongoose.connect(process.env.MONGO_URL!, { dbName: 'menu_test' })
    }
  })
})
