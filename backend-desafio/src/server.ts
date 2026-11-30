import dotenv from 'dotenv'
import mongoose from 'mongoose'
import app from './app'
import Menu from './models/menu'

dotenv.config({ quiet: true })

const { MONGO_URL, HOST = 'http://localhost', PORT = '8000' } = process.env

async function start() {
  if (!MONGO_URL) throw new Error('MONGO_URL environment variable is required')

  await mongoose.connect(MONGO_URL)
  await Menu.init()
  console.log('MongoDB connection established')

  app.listen(Number(PORT), error => {
    if (error) throw error
    console.log(`Server is running at ${HOST}:${PORT}`)
  })
}

start().catch(error => {
  console.error('Failed to start server', error)
  process.exit(1)
})
