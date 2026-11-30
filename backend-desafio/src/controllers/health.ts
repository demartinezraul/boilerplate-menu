import { Request, Response } from 'express'
import mongoose from 'mongoose'

const CONNECTED = 1

export default {
  check: async (_req: Request, res: Response) => {
    if (await isMongoUp()) {
      res.json({ status: 'ok', mongo: 'up' })
      return
    }
    res.status(503).json({ status: 'error', mongo: 'down' })
  },
}

async function isMongoUp(): Promise<boolean> {
  const { readyState, db } = mongoose.connection
  if (readyState !== CONNECTED || !db) return false
  try {
    await db.admin().ping()
    return true
  } catch {
    return false
  }
}
