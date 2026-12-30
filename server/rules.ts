import { serviceDays, stages, type Sample, type Health, type Stage, type Command, type Step, type Order } from '../shared/model.ts'

export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

function nextDate(date: string): string {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}
function weekday(date: string): boolean {
  const day = new Date(date + 'T00:00:00Z').getUTCDay()
  return day > 0 && day < 6
}

export function addBusinessDays(start: string, count: number): string {
  if (!isDate(start) || !Number.isInteger(count) || count < 0) throw new Error('Invalid date or day count')
  let date = start
  while (count > 0) {
    date = nextDate(date)
    if (weekday(date)) count--
  }
  return date
}

export function businessAge(from: string, today: string): number {
  let n = 0
  for (let date = from; date < today;) {
    date = nextDate(date)
    if (weekday(date)) n++
  }
  return n
}

export function serviceHealth(stage: Stage, due: string, today: string): Health {
  if (stage === 'DELIVERED') return 'Delivered'
  if (due < today) return 'Late'
  return due <= addBusinessDays(today, 2) ? 'At risk' : 'On track'
}

export class RuleViolation extends Error {}
type Transition = Pick<Sample, 'stage' | 'heldFrom' | 'holdReason'>
export function move(current: Transition, action: Command, reason?: string): Transition {
  if (current.stage === 'DELIVERED') throw new RuleViolation('Delivered orders cannot be changed.')
  if (action === 'hold') {
    if (current.stage === 'ON_HOLD') throw new RuleViolation('This order is already on hold.')
    if (!reason?.trim()) throw new RuleViolation('A hold reason is required.')
    return { stage: 'ON_HOLD', heldFrom: current.stage, holdReason: reason.trim() }
  }
  if (action === 'resume') {
    if (current.stage !== 'ON_HOLD' || !current.heldFrom || current.heldFrom === 'DELIVERED') {
      throw new RuleViolation('Only an active hold can be resumed.')
    }
    return { stage: current.heldFrom, heldFrom: null, holdReason: null }
  }
  if (action !== 'advance' || current.stage === 'ON_HOLD') throw new RuleViolation('Resume the order before advancing.')
  const next = stages[stages.indexOf(current.stage as Step) + 1]
  if (!next) throw new RuleViolation('No next stage.')
  return { stage: next, heldFrom: null, holdReason: null }
}

export function priority(order: Sample, health: Health, today: string): Order['priority'] {
  if (health === 'Delivered') return { score: 0, reasons: [] }
  let score = 0
  const reasons: string[] = []
  const add = (points: number, label: string) => { score += points; reasons.push(label + ' (+' + points + ')') }
  if (health === 'Late') add(100, 'Service overdue')
  else if (health === 'At risk') add(50, 'Service due soon')
  if (order.neededBy && order.neededBy < today) add(70, 'Customer date missed')
  else if (order.neededBy && order.neededBy <= addBusinessDays(today, 2)) add(35, 'Customer date near')
  const age = businessAge(order.stageSince, today)
  if (age > 0) add(Math.min(age * 2, 20), 'Waiting in current stage')
  if (order.stage === 'ON_HOLD' && age >= 2) add(10, 'Stale hold: follow up')
  if (order.stage === 'ISSUED') add(5, 'Ready for delivery')
  return { score, reasons }
}

export function enrich(row: Sample & { revision: number }, today: string, duplicates: string[]): Order {
  const { email: _email, ...safe } = row
  const dueDate = addBusinessDays(row.receivedOn, serviceDays[row.service])
  const health = serviceHealth(row.stage, dueDate, today)
  return { ...safe, dueDate, health, duplicateRefs: duplicates, priority: priority(row, health, today) }
}
export function duplicateKey(order: Sample): string {
  return JSON.stringify([order.email.trim().toLowerCase(), order.service, order.receivedOn, order.neededBy])
}
export function chooseQueue(orders: Order[]): string[] {
  return orders.filter(o => o.stage !== 'DELIVERED').sort((a, b) =>
    b.priority.score - a.priority.score || a.dueDate.localeCompare(b.dueDate) ||
    a.stageSince.localeCompare(b.stageSince) || a.reference.localeCompare(b.reference)
  ).slice(0, 10).map(o => o.reference)
}
