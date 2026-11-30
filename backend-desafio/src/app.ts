import express from 'express'
import health from './controllers/health'
import { errorHandler, notFound } from './middlewares/error'
import menuRoutes from './routes/menu'

const app = express()

app.get('/health', health.check)
app.use(express.json({ limit: '10kb' }))
app.use('/api/v1/menu', menuRoutes)
app.use(notFound)
app.use(errorHandler)

export default app
