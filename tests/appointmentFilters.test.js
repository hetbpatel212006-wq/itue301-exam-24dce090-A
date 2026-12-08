import assert from 'node:assert/strict'
import test from 'node:test'
import { filterAppointments } from '../src/appointmentFilters.js'

const appointments = [
  { appointmentNo: 'MS-001', status: 'booked', visitType: 'video' },
  { appointmentNo: 'MS-002', status: 'booked', visitType: 'in-person' },
  { appointmentNo: 'MS-003', status: 'completed', visitType: 'video' },
]

test('combines status and visit-type filters on the same appointments', () => {
  assert.deepEqual(filterAppointments(appointments, 'booked', 'video'), [appointments[0]])
})

test('All filters preserve all appointments or only the selected visit type', () => {
  assert.deepEqual(filterAppointments(appointments, 'All', 'All'), appointments)
  assert.deepEqual(filterAppointments(appointments, 'All', 'video'), [appointments[0], appointments[2]])
})
