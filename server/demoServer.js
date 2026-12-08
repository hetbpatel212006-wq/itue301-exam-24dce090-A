import 'dotenv/config'
import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import cors from 'cors'
import express from 'express'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import NodeCache from 'node-cache'
import { authGuard } from './middleware/authGuard.js'
import { authorize } from './middleware/authorize.js'
import { errorHandler } from './middleware/errorHandler.js'
import { notFound } from './middleware/notFound.js'
import { requestLogger } from './middleware/requestLogger.js'
import { validateAppointment } from './middleware/validateAppointment.js'
import { appointmentEvents, backgroundWorkMetrics } from './events/appointmentEvents.js'

const app = express()
const port = Number(process.env.PORT ?? 5000)
const secret = process.env.JWT_SECRET ?? 'local-development-only-secret-change-before-deploy'
const isProduction = process.env.NODE_ENV === 'production'
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const users = []
const doctors = []
const appointments = []
const doctorCache = new NodeCache({ stdTTL: 60, checkperiod: 60 })

function id() {
  return crypto.randomBytes(12).toString('hex')
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status })
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    ...(user.doctorId ? { doctorId: user.doctorId } : {}),
  }
}

function createToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, secret, { expiresIn: '1h' })
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next)
}

function doctorView(doctor) {
  return {
    _id: doctor.id,
    name: doctor.name,
    specialization: doctor.specialization,
    consultationFee: doctor.consultationFee,
    isAvailable: doctor.isAvailable,
  }
}

function appointmentView(appointment, { includePatient = false } = {}) {
  const doctor = doctors.find((entry) => entry.id === appointment.doctorId)
  const patient = users.find((entry) => entry.id === appointment.patientId)
  return {
    appointmentNo: appointment.appointmentNo,
    patientId: includePatient && patient ? { name: patient.name, phone: patient.phone } : appointment.patientId,
    doctorId: doctor ? { name: doctor.name, specialization: doctor.specialization } : appointment.doctorId,
    date: appointment.date,
    timeSlot: appointment.timeSlot,
    visitType: appointment.visitType,
    fee: appointment.fee,
    status: appointment.status,
  }
}

app.use(requestLogger)
app.use(cors())
app.use(express.json({ limit: '32kb' }))

app.get('/api/v1/health', (req, res) => res.json({ status: 'ok', database: 'in-memory demo' }))

app.post('/api/v1/auth/register', asyncRoute(async (req, res) => {
  const name = String(req.body?.name ?? '').trim()
  const email = String(req.body?.email ?? '').trim().toLowerCase()
  const password = String(req.body?.password ?? '')
  const phone = String(req.body?.phone ?? '').trim()
  if (!name || !email || !password || !phone) throw httpError(400, 'Name, email, password, and phone are required.')
  if (name.length < 2 || name.length > 100) throw httpError(400, 'Name must be between 2 and 100 characters.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Enter a valid email address.')
  if (password.length < 8) throw httpError(400, 'Password must be at least 8 characters.')
  if (!/^\d{10}$/.test(phone)) throw httpError(400, 'Phone number must contain exactly 10 digits.')
  if (users.some((user) => user.email === email)) throw httpError(409, 'An account with this email already exists.')

  const user = {
    id: id(),
    name,
    email,
    passwordHash: await bcrypt.hash(password, 12),
    phone,
    role: 'patient',
  }
  users.push(user)
  return res.status(201).json({ message: 'Patient account created.', user: publicUser(user) })
}))

app.post('/api/v1/auth/login', asyncRoute(async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase()
  const password = String(req.body?.password ?? '')
  const user = users.find((candidate) => candidate.email === email)
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw httpError(401, 'Email or password is incorrect.')
  }
  return res.json({ token: createToken(user), user: publicUser(user) })
}))

app.get('/api/v1/doctors', (req, res) => {
  const cacheKey = 'doctors:available'
  const cached = doctorCache.get(cacheKey)
  if (cached) {
    res.set('X-Cache', 'HIT')
    return res.json({ doctors: cached })
  }
  const availableDoctors = doctors.filter((doctor) => doctor.isAvailable).map(doctorView)
  doctorCache.set(cacheKey, availableDoctors)
  res.set('X-Cache', 'MISS')
  return res.json({ doctors: availableDoctors })
})

app.get('/api/v1/doctors/:doctorId', (req, res, next) => {
  const cached = doctorCache.get(`doctor:${req.params.doctorId}`)
  if (cached) return res.json({ doctor: cached })
  const doctor = doctors.find((entry) => entry.id === req.params.doctorId)
  if (!doctor) return next(httpError(404, 'Doctor not found.'))
  const view = doctorView(doctor)
  doctorCache.set(`doctor:${doctor.id}`, view)
  return res.json({ doctor: view })
})

app.post('/api/v1/doctors', authGuard, authorize('admin'), (req, res, next) => {
  try {
    const fee = Number(req.body?.consultationFee)
    if (!req.body?.name || !req.body?.specialization || !Number.isFinite(fee) || fee < 100 || fee > 5000) {
      throw httpError(400, 'Name, specialization, and a fee between 100 and 5000 are required.')
    }
    const doctor = {
      id: id(),
      name: String(req.body.name).trim(),
      specialization: String(req.body.specialization).trim(),
      consultationFee: fee,
      isAvailable: req.body.isAvailable ?? true,
    }
    doctors.push(doctor)
    doctorCache.del('doctors:available')
    return res.status(201).json({ doctor: doctorView(doctor) })
  } catch (error) {
    return next(error)
  }
})

app.patch('/api/v1/doctors/:id', authGuard, authorize('doctor'), (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw httpError(400, 'Invalid doctor ID.')
    if (typeof req.body?.isAvailable !== 'boolean') {
      throw httpError(400, 'isAvailable must be a Boolean.')
    }
    const account = users.find((entry) => entry.id === req.user.id)
    if (!account?.doctorId) throw httpError(409, 'This doctor account is not linked to a doctor profile.')
    if (account.doctorId !== req.params.id) throw httpError(403, 'You can only update your own doctor profile.')
    const doctor = doctors.find((entry) => entry.id === req.params.id)
    if (!doctor) throw httpError(404, 'Doctor not found.')
    doctor.isAvailable = req.body.isAvailable
    doctorCache.del('doctors:available')
    return res.json({ doctor: doctorView(doctor) })
  } catch (error) {
    return next(error)
  }
})

app.post('/api/v1/appointments', validateAppointment, authGuard, authorize('patient'), (req, res, next) => {
  try {
    const { doctorId, date, timeSlot } = req.body ?? {}
    const visitType = req.body?.visitType ?? 'in-person'

    const doctor = doctors.find((entry) => entry.id === doctorId && entry.isAvailable)
    if (!doctor) throw httpError(400, 'Doctor does not exist or is not available.')
    const duplicate = appointments.some((appointment) =>
      appointment.doctorId === doctorId
      && appointment.date === date
      && appointment.timeSlot === timeSlot
      && appointment.status !== 'cancelled')
    if (duplicate) throw httpError(409, 'That doctor and time slot are already booked.')

    const appointment = {
      appointmentNo: `MS-${Date.now()}-${crypto.randomInt(100000, 1000000)}`,
      patientId: req.user.id,
      doctorId,
      date,
      timeSlot,
      visitType,
      fee: Math.round(doctor.consultationFee * (visitType === 'video' ? 0.8 : 1)),
      status: 'booked',
    }
    appointments.push(appointment)
    appointmentEvents.emit('appointment-booked', {
      appointmentNo: appointment.appointmentNo,
      doctorName: doctor.name,
      date,
      timeSlot,
    })
    return res.status(201).json({ appointment: appointmentView(appointment) })
  } catch (error) {
    return next(error)
  }
})

app.get('/api/v1/appointments/my', authGuard, authorize('patient'), (req, res) => {
  const results = appointments
    .filter((appointment) => appointment.patientId === req.user.id)
    .sort((left, right) => right.date.localeCompare(left.date) || left.timeSlot.localeCompare(right.timeSlot))
    .map((appointment) => appointmentView(appointment))
  return res.json({ appointments: results })
})

app.patch('/api/v1/appointments/:id/cancel', authGuard, (req, res, next) => {
  const appointment = appointments.find((entry) =>
    entry.appointmentNo === req.params.id || entry.id === req.params.id)
  if (!appointment) return next(httpError(404, 'Appointment not found.'))
  if (appointment.patientId !== req.user.id) return next(httpError(403, 'You can only cancel your own appointment.'))
  if (appointment.status !== 'booked') return next(httpError(400, 'Only booked appointments can be cancelled.'))
  appointment.status = 'cancelled'
  return res.json({ message: 'Appointment cancelled.', appointment: appointmentView(appointment) })
})

app.get('/api/v1/appointments/doctor', authGuard, authorize('doctor'), (req, res, next) => {
  const doctorId = users.find((entry) => entry.id === req.user.id)?.doctorId
  if (!doctorId) return next(httpError(409, 'This doctor account is not linked to a doctor profile.'))
  const results = appointments
    .filter((appointment) => appointment.doctorId === doctorId)
    .sort((left, right) => left.date.localeCompare(right.date) || left.timeSlot.localeCompare(right.timeSlot))
    .map((appointment) => appointmentView(appointment, { includePatient: true }))
  return res.json({ appointments: results })
})

app.patch('/api/v1/appointments/:id/status', authGuard, authorize('doctor'), (req, res, next) => {
  const doctorId = users.find((entry) => entry.id === req.user.id)?.doctorId
  if (!doctorId) return next(httpError(409, 'This doctor account is not linked to a doctor profile.'))
  const appointment = appointments.find((entry) =>
    (entry.appointmentNo === req.params.id || entry.id === req.params.id) && entry.doctorId === doctorId)
  if (!appointment) return next(httpError(404, 'Appointment not found.'))
  const nextStatus = { booked: 'checked-in', 'checked-in': 'in-consultation', 'in-consultation': 'completed' }[appointment.status]
  if (!nextStatus || req.body?.status !== nextStatus) {
    return next(httpError(400, 'Appointment status can only move to its next visit stage.'))
  }
  appointment.status = nextStatus
  return res.json({ appointment: appointmentView(appointment) })
})

app.delete('/api/v1/admin/cache', authGuard, authorize('admin'), (req, res) => {
  doctorCache.flushAll()
  return res.json({ message: 'Doctor cache cleared.' })
})

app.get('/api/v1/admin/metrics', authGuard, authorize('admin'), (req, res) => {
  return res.json({ doctorCache: doctorCache.getStats(), backgroundAppointments: { ...backgroundWorkMetrics } })
})

if (isProduction) {
  app.use(express.static(path.join(projectRoot, 'dist')))
  app.get(/^(?!\/api\/).*/, (req, res, next) => {
    res.sendFile(path.join(projectRoot, 'dist', 'index.html'), (error) => {
      if (error) next(error)
    })
  })
}
app.use(notFound)
app.use(errorHandler)

async function seedDemoData() {
  const seededDoctors = [
    { name: 'Aisha Shah', specialization: 'Cardiology', consultationFee: 800 },
    { name: 'Rohan Mehta', specialization: 'Dermatology', consultationFee: 600 },
    { name: 'Neha Kulkarni', specialization: 'Pediatrics', consultationFee: 500, isAvailable: false },
  ].map((doctor) => ({ id: id(), isAvailable: true, ...doctor }))
  doctors.push(...seededDoctors)

  users.push(
    {
      id: id(),
      name: 'MediSlot Admin',
      email: 'admin@medislot.local',
      phone: '9000000001',
      passwordHash: await bcrypt.hash(process.env.DEMO_ADMIN_PASSWORD ?? 'Admin123!', 12),
      role: 'admin',
    },
    {
      id: id(),
      name: seededDoctors[0].name,
      email: 'doctor@medislot.local',
      phone: '9000000002',
      passwordHash: await bcrypt.hash(process.env.DEMO_DOCTOR_PASSWORD ?? 'Doctor123!', 12),
      role: 'doctor',
      doctorId: seededDoctors[0].id,
    },
  )
}

if (isProduction && !process.env.MONGO_URI && !process.env.MONGODB_URI) {
  throw new Error('MONGO_URI is required in production.')
}

await seedDemoData()
app.listen(port, () => console.info(`MediSlot demo API ready at http://localhost:${port}`))
