export const stages = ['RECEIVED', 'DOCS_CHECKED', 'SUBMITTED', 'ISSUED', 'DELIVERED'] as const
export type Step = typeof stages[number]
export type Stage = Step | 'ON_HOLD'
export const serviceDays = { POLICE_CERT: 10, APOSTILLE: 7, FINGERPRINT: 3 } as const
export type Service = keyof typeof serviceDays
export type Health = 'Late' | 'At risk' | 'On track' | 'Delivered'
export type Command = 'advance' | 'hold' | 'resume'

export interface Sample {
  reference: string
  customerName: string
  email: string
  service: Service
  receivedOn: string
  stage: Stage
  stageSince: string
  neededBy: string | null
  heldFrom: Step | null
  holdReason: string | null
}
export interface Order extends Omit<Sample, 'email'> {
  revision: number
  dueDate: string
  health: Health
  duplicateRefs: string[]
  priority: { score: number; reasons: string[] }
}
export interface AuditEntry {
  revision: number
  fromStage: Stage
  toStage: Stage
  actor: string
  timestamp: string
  action: Command
  reason: string | null
}
export interface DeskData {
  today: string
  orders: Order[]
  queue: string[]
}
export interface TrackingResult {
  reference: string
  service: Service
  stage: Stage
  stageSince: string
}
export const stageLabel: Record<Stage, string> = {
  RECEIVED: 'Received', DOCS_CHECKED: 'Documents checked', SUBMITTED: 'Submitted',
  ISSUED: 'Issued', DELIVERED: 'Delivered', ON_HOLD: 'On hold'
}
export const serviceLabel: Record<Service, string> = {
  POLICE_CERT: 'Police certificate', APOSTILLE: 'Apostille', FINGERPRINT: 'Fingerprinting'
}
