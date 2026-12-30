import express, { type ErrorRequestHandler } from 'express'
import type { Store } from './db.ts'
import { Conflict, Missing } from './db.ts'
import { RuleViolation } from './rules.ts'
import type { Command } from '../shared/model.ts'

const genericLookupError = 'No matching order. Please check your reference and email.'
export function createApp(store: Store, today: string) {
  const app = express()
  app.disable('x-powered-by')
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    res.set('X-Content-Type-Options', 'nosniff')
    next()
  })
  app.use('/api', express.json({ limit: '8kb' }))
  app.get('/api/desk', (_req, res) => { res.json(store.snapshot(today)) })
  app.get('/api/desk/:reference/history', (req, res) => { res.json(store.history(req.params.reference)) })
  app.post('/api/desk/:reference/transition', (req, res) => {
    const value: unknown = req.body
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      res.status(400).json({ error: 'A JSON object is required.' }); return
    }
    const input = value as Record<string, unknown>
    const allowed = ['action', 'actor', 'revision', 'reason']
    if (Object.keys(input).some(k => !allowed.includes(k)) ||
      typeof input.action !== 'string' || !['advance', 'hold', 'resume'].includes(input.action) ||
      typeof input.actor !== 'string' || !input.actor.trim() || input.actor.trim().length > 80 ||
      typeof input.revision !== 'number' || !Number.isSafeInteger(input.revision) || input.revision < 0 ||
      (input.reason !== undefined && (typeof input.reason !== 'string' || input.reason.length > 500))) {
      res.status(400).json({ error: 'Check action, staff name, revision and hold reason.' }); return
    }
    store.change(req.params.reference, input.revision, input.action as Command, input.actor.trim(),
      input.reason as string | undefined, today)
    res.json(store.snapshot(today))
  })
  app.post('/api/track', (req, res) => {
    const input = req.body as Record<string, unknown> | undefined
    if (!input || typeof input.reference !== 'string' || input.reference.length > 40 ||
      typeof input.email !== 'string' || input.email.length > 254 || Object.keys(input).length !== 2) {
      res.status(404).json({ error: genericLookupError }); return
    }
    const match = store.track(input.reference, input.email)
    if (!match) { res.status(404).json({ error: genericLookupError }); return }
    res.json(match)
  })
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'Unknown API endpoint.' }) })
  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof Missing) { res.status(404).json({ error: err.message }); return }
    if (err instanceof Conflict) { res.status(409).json({ error: err.message }); return }
    if (err instanceof RuleViolation) { res.status(422).json({ error: err.message }); return }
    if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
      res.status(400).json({ error: 'Invalid or oversized JSON request.' }); return
    }
    console.error(err)
    res.status(500).json({ error: 'Unexpected server error.' })
  }
  app.use(errorHandler)
  return app
}
