import express from 'express'
import { fileURLToPath } from 'node:url'
import { createStore } from './db.ts'
import { createApp } from './app.ts'
import { TODAY } from './config.ts'

const store = createStore(process.env.DB_PATH ?? 'papertrail.sqlite')
const app = createApp(store, TODAY)
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
app.use(express.static(dist))
app.get('/track', (_req, res) => { res.sendFile('index.html', { root: dist }) })
app.get('/queue', (_req, res) => { res.sendFile('index.html', { root: dist }) })
const port = Number(process.env.PORT ?? 3000)
const server = app.listen(port, process.env.HOST ?? '127.0.0.1', () => console.log(`PaperTrail Desk · http://localhost:${port} · reference date ${TODAY}`))
function shutdown() { server.close(() => { store.close(); process.exit(0) }) }
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
