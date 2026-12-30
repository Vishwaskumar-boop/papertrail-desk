import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addBusinessDays, businessAge, isDate, serviceHealth, move, enrich, chooseQueue, duplicateKey } from '../server/rules.ts'
import { stages, type Sample } from '../shared/model.ts'

const today = '2027-01-11'
const sample: Sample = {
  reference: 'PT-TEST', customerName: 'Example', email: ' Example@Example.COM ', service: 'FINGERPRINT',
  receivedOn: '2027-01-07', stage: 'RECEIVED', stageSince: '2027-01-07', neededBy: null, heldFrom: null, holdReason: null
}
test('working days exclude receipt and weekends, including weekend receipt and year crossing', () => {
  assert.equal(addBusinessDays('2027-01-08', 3), '2027-01-13')
  assert.equal(addBusinessDays('2027-01-02', 10), '2027-01-15')
  assert.equal(addBusinessDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addBusinessDays('2027-01-10', 0), '2027-01-10')
  assert.equal(businessAge('2027-01-08', today), 1)
  assert.equal(isDate('2027-02-30'), false)
  assert.throws(() => addBusinessDays('2027-02-30', 1))
})
test('risk boundaries and terminal delivered status', () => {
  assert.equal(serviceHealth('RECEIVED', '2027-01-08', today), 'Late')
  assert.equal(serviceHealth('RECEIVED', today, today), 'At risk')
  assert.equal(serviceHealth('ON_HOLD', '2027-01-13', today), 'At risk')
  assert.equal(serviceHealth('SUBMITTED', '2027-01-14', today), 'On track')
  assert.equal(serviceHealth('DELIVERED', '2027-01-04', today), 'Delivered')
  assert.equal(serviceHealth('ISSUED', '2027-01-19', '2027-01-15'), 'At risk')
})
test('advance is exactly one stage; hold/resume returns to every permissible stage', () => {
  for (let i=0;i<stages.length-1;i++) {
    const current = {...sample,stage:stages[i]}
    assert.equal(move(current,'advance').stage,stages[i+1])
    const paused = move(current,'hold',' Wait for document ')
    assert.deepEqual(paused,{stage:'ON_HOLD',heldFrom:stages[i],holdReason:'Wait for document'})
    assert.throws(()=>move(paused,'advance'))
    assert.throws(()=>move(paused,'hold','again'))
    assert.deepEqual(move(paused,'resume'),{stage:stages[i],heldFrom:null,holdReason:null})
  }
})
test('reject blank hold reason, resume from active stage, all terminal mutations', () => {
  assert.throws(()=>move(sample,'hold','  '))
  assert.throws(()=>move(sample,'resume'))
  for (const action of ['advance','hold','resume'] as const) assert.throws(()=>move({...sample,stage:'DELIVERED'},action,'x'))
  // Existing dirty imported hold may be resumed even without a historical reason.
  assert.equal(move({...sample,stage:'ON_HOLD',heldFrom:'DOCS_CHECKED'},'resume').stage,'DOCS_CHECKED')
})
test('due date ignores requested customer date; urgency scoring and normalized duplicate key', () => {
  const base = enrich({...sample,revision:0},today,[])
  const urgent = enrich({...sample,neededBy:'2027-01-11',revision:0},today,[])
  assert.equal(base.dueDate,'2027-01-12')
  assert.equal(urgent.dueDate,base.dueDate)
  assert.ok(urgent.priority.score > base.priority.score)
  assert.equal(duplicateKey(sample),duplicateKey({...sample,email:'example@example.com'}))
  assert.ok(!Object.hasOwn(base,'email'))
})
test('queue ranks strongest signals first, caps at ten, excludes delivered, tie is stable', () => {
  const orders = Array.from({length:12},(_,i)=>enrich({...sample,reference:'T'+String(i).padStart(2,'0'),revision:0},today,[]))
  const urgent = enrich({...sample,reference:'T99',neededBy:'2027-01-10',revision:0},today,[])
  const delivered = enrich({...sample,reference:'T00-D',stage:'DELIVERED',revision:0},today,[])
  const queue = chooseQueue([...orders.reverse(),delivered,urgent])
  assert.equal(queue.length,10)
  assert.equal(queue[0],'T99')
  assert.equal(queue[1],'T00')
  assert.ok(!queue.includes(delivered.reference))
})
