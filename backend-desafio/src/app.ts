import express from 'express'
import { errorHandler, notFound } from './middlewares/error'

const app = express()

app.use(express.json({ limit: '10kb' }))
app.use(notFound)
app.use(errorHandler)

export default app
