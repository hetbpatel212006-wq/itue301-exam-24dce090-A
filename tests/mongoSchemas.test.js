import assert from 'node:assert/strict'
import test from 'node:test'
import mongoose from 'mongoose'
import { Appointment, Doctor, User } from '../server/models.js'

const userDocument = (phone) => new User({
  name: 'Test Patient',
  email: 'PATIENT@example.com',
  password: 'Password123!',
  phone,
})

test('all MongoDB models enable timestamps and User enforces the required account shape', async () => {
  for (const model of [User, Doctor, Appointment]) {
    assert.equal(model.schema.options.timestamps, true)
  }

  const user = userDocument('1234567890')
  assert.equal(user.email, 'patient@example.com')
  assert.equal(user.role, 'patient')
  assert.equal(User.schema.path('password').options.select, false)
  await user.validate()

  await assert.rejects(
    () => userDocument('+11234567890').validate(),
    (error) => error.name === 'ValidationError' && Boolean(error.errors.phone),
  )
})

test('Doctor consultation fees are constrained to the required range', async () => {
  const doctorFor = (consultationFee) => new Doctor({
    name: 'Test Doctor',
    specialization: 'Cardiology',
    consultationFee,
  })

  assert.equal(doctorFor(100).isAvailable, true)
  await doctorFor(100).validate()
  await assert.rejects(() => doctorFor(99).validate(), (error) => Boolean(error.errors.consultationFee))
  await assert.rejects(() => doctorFor(5001).validate(), (error) => Boolean(error.errors.consultationFee))
})

test('Appointment defaults, enums and required compound indexes are configured', async () => {
  const appointment = new Appointment({
    appointmentNo: `MS-${Date.now()}-123456`,
    patientId: new mongoose.Types.ObjectId(),
    doctorId: new mongoose.Types.ObjectId(),
    date: new Date('2027-01-01T00:00:00.000Z'),
    timeSlot: '09:00',
    fee: 0,
  })

  assert.equal(appointment.visitType, 'in-person')
  assert.equal(appointment.status, 'booked')
  await appointment.validate()
  await assert.rejects(
    () => new Appointment({
      appointmentNo: `MS-${Date.now()}-654321`,
      patientId: new mongoose.Types.ObjectId(),
      doctorId: new mongoose.Types.ObjectId(),
      date: new Date('2027-01-01T00:00:00.000Z'),
      timeSlot: '13:00',
      visitType: 'onsite',
      fee: 0,
    }).validate(),
    (error) => Boolean(error.errors.timeSlot && error.errors.visitType),
  )

  const indexes = Appointment.schema.indexes().map(([fields]) => fields)
  assert.ok(indexes.some((fields) =>
    fields.doctorId === 1 && fields.date === 1 && fields.timeSlot === 1))
  assert.ok(indexes.some((fields) => fields.patientId === 1 && fields.date === -1))
})
