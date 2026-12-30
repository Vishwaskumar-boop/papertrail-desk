import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import type { Sample, AuditEntry, Command, Order, TrackingResult } from '../shared/model.ts'
import { chooseQueue, duplicateKey, enrich, move } from './rules.ts'

type Stored = Sample & { revision: number }
const seed = JSON.parse(readFileSync(new URL('../data/orders.json', import.meta.url), 'utf8')) as Sample[]

export class Conflict extends Error {}
export class Missing extends Error {}

export function createStore(path = 'papertrail.sqlite') {
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS orders (
      reference TEXT PRIMARY KEY, customerName TEXT NOT NULL, email TEXT NOT NULL,
      service TEXT NOT NULL CHECK(service IN ('POLICE_CERT','APOSTILLE','FINGERPRINT')),
      receivedOn TEXT NOT NULL, stage TEXT NOT NULL CHECK(stage IN ('RECEIVED','DOCS_CHECKED','SUBMITTED','ISSUED','DELIVERED','ON_HOLD')),
      stageSince TEXT NOT NULL, neededBy TEXT, heldFrom TEXT, holdReason TEXT,
      revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
      CHECK((stage = 'ON_HOLD' AND heldFrom IN ('RECEIVED','DOCS_CHECKED','SUBMITTED','ISSUED') AND heldFrom IS NOT NULL)
        OR (stage <> 'ON_HOLD' AND heldFrom IS NULL AND holdReason IS NULL))
    );
    CREATE TABLE IF NOT EXISTS history (
      reference TEXT NOT NULL REFERENCES orders(reference), revision INTEGER NOT NULL,
      fromStage TEXT NOT NULL, toStage TEXT NOT NULL, actor TEXT NOT NULL,
      timestamp TEXT NOT NULL, action TEXT NOT NULL CHECK(action IN ('advance','hold','resume')), reason TEXT,
      PRIMARY KEY(reference, revision)
    );
  `)
  const insert = db.prepare(`INSERT OR IGNORE INTO orders
    (reference,customerName,email,service,receivedOn,stage,stageSince,neededBy,heldFrom,holdReason)
    VALUES(?,?,?,?,?,?,?,?,?,?)`)
  // Import by stable reference; never overwrite staff edits on restart.
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const o of seed) insert.run(o.reference, o.customerName, o.email.trim().toLowerCase(),
      o.service, o.receivedOn, o.stage, o.stageSince, o.neededBy, o.heldFrom, o.holdReason)
    db.exec('COMMIT')
  } catch (e) { db.exec('ROLLBACK'); db.close(); throw e }

  function get(reference: string): Stored | undefined {
    return db.prepare('SELECT * FROM orders WHERE reference = ?').get(reference) as unknown as Stored | undefined
  }
  function snapshot(today: string) {
    const rows = db.prepare('SELECT * FROM orders ORDER BY reference').all() as unknown as Stored[]
    const groups = new Map<string, string[]>()
    for (const row of rows) {
      const key = duplicateKey(row)
      groups.set(key, [...(groups.get(key) ?? []), row.reference])
    }
    const orders: Order[] = rows.map(row => enrich(row, today, groups.get(duplicateKey(row))!.filter(ref => ref !== row.reference)))
    return { today, orders, queue: chooseQueue(orders) }
  }
  function history(reference: string): AuditEntry[] {
    if (!get(reference)) throw new Missing('Order not found.')
    return db.prepare(`SELECT revision,fromStage,toStage,actor,timestamp,action,reason
      FROM history WHERE reference = ? ORDER BY revision DESC`).all(reference) as unknown as AuditEntry[]
  }
  function change(reference: string, expected: number, action: Command, actor: string, reason: string | undefined, today: string) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const order = get(reference)
      if (!order) throw new Missing('Order not found.')
      if (order.revision !== expected) throw new Conflict('Order changed. Refresh and review the latest status.')
      const next = move(order, action, reason)
      const revision = order.revision + 1
      db.prepare(`UPDATE orders SET stage=?,heldFrom=?,holdReason=?,stageSince=?,revision=?
        WHERE reference=? AND revision=?`).run(next.stage, next.heldFrom, next.holdReason, today, revision, reference, expected)
      db.prepare(`INSERT INTO history(reference,revision,fromStage,toStage,actor,timestamp,action,reason)
        VALUES(?,?,?,?,?,?,?,?)`).run(reference, revision, order.stage, next.stage, actor, new Date().toISOString(),
        action, action === 'hold' ? next.holdReason : action === 'resume' ? order.holdReason : null)
      db.exec('COMMIT')
    } catch (e) { db.exec('ROLLBACK'); throw e }
  }
  function track(reference: string, email: string): TrackingResult | undefined {
    return db.prepare(`SELECT reference,service,stage,stageSince FROM orders
      WHERE reference = ? AND email = ?`).get(reference.trim().toUpperCase(), email.trim().toLowerCase()) as unknown as TrackingResult | undefined
  }
  return { snapshot, history, change, track, close: () => db.close() }
}
export type Store = ReturnType<typeof createStore>
