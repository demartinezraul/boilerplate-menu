import express from 'express'
import { errorHandler, notFound } from './middlewares/error'
import menuRoutes from './routes/menu'

const app = express()

app.use(express.json({ limit: '10kb' }))
app.use('/api/v1/menu', menuRoutes)
app.use(notFound)
app.use(errorHandler)

export default app
