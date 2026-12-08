import 'dotenv/config'
import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import cors from 'cors'
import express from 'express'
import jwt from 'jsonwebtoken'
import NodeCache from 'node-cache'
import mongoose from 'mongoose'
import { appointmentEvents, backgroundWorkMetrics } from './events/appointmentEvents.js'
import { closeDatabase, connectDatabase } from './db.js'
import { Appointment, Doctor, User } from './models.js'
import { authGuard } from './middleware/authGuard.js'
import { authorize } from './middleware/authorize.js'
import { errorHandler } from './middleware/errorHandler.js'
import { notFound } from './middleware/notFound.js'
import { requestLogger } from './middleware/requestLogger.js'
import { validateAppointment } from './middleware/validateAppointment.js'

const app = express()
const router = express.Router()
const doctorCache = new NodeCache({ stdTTL: 60, checkperiod: 60 })
const port = Number(process.env.PORT ?? 5000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid TCP port.')
const isProduction = process.env.NODE_ENV === 'production'
const secret = process.env.JWT_SECRET ?? 'local-development-only-secret-change-before-deploy'
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(__dirname, '..')
let databaseReady = false
let databaseReadyPromise
const transitions = {
  booked: 'checked-in',
  'checked-in': 'in-consultation',
  'in-consultation': 'completed',
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status })
}

function publicUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    ...(user.doctorId ? { doctorId: user.doctorId } : {}),
  }
}

function createToken(user) {
  return jwt.sign({ id: user._id.toString(), role: user.role }, secret, { expiresIn: '1h' })
}

function normalizeDoctor(doctor) {
  return {
    _id: doctor._id,
    name: doctor.name,
    specialization: doctor.specialization,
    consultationFee: doctor.consultationFee,
    isAvailable: doctor.isAvailable,
  }
}

async function seedDevelopmentData() {
  if (process.env.SEED_DEMO_DATA === 'false') return

  const demoDoctors = [
    { name: 'Aisha Shah', specialization: 'Cardiology', consultationFee: 800 },
    { name: 'Rohan Mehta', specialization: 'Dermatology', consultationFee: 600 },
    { name: 'Neha Kulkarni', specialization: 'Pediatrics', consultationFee: 500, isAvailable: false },
  ]

  const doctors = []
  for (const data of demoDoctors) {
    let doctor = await Doctor.findOne({ name: data.name })
    if (!doctor) doctor = await Doctor.create(data)
    else if (data.isAvailable === false && doctor.isAvailable !== false) {
      doctor.isAvailable = false
      await doctor.save()
    }
    doctors.push(doctor)
  }

  const demoAccounts = [
    {
      name: 'MediSlot Admin',
      email: 'admin@medislot.local',
      phone: '9000000001',
      password: process.env.DEMO_ADMIN_PASSWORD ?? 'Admin123!',
      role: 'admin',
    },
    {
      name: doctors[0].name,
      email: 'doctor@medislot.local',
      phone: '9000000002',
      password: process.env.DEMO_DOCTOR_PASSWORD ?? 'Doctor123!',
      role: 'doctor',
      doctorId: doctors[0]._id,
    },
  ]

  for (const account of demoAccounts) {
    const existing = await User.findOne({ email: account.email })
    if (!existing) await User.create(account)
  }
}

app.use(requestLogger)
app.use(cors())
app.use(express.json({ limit: '32kb' }))

app.post('/api/v1/appointments', validateAppointment)

router.get('/health', (req, res) => {
  const status = databaseReady ? 200 : 503
  return res.status(status).json({
    status: databaseReady ? 'ok' : 'starting',
    database: mongoose.connection.readyState === 1 ? 'connected' : 'connecting',
  })
})

router.post('/auth/register', async (req, res) => {
  const { name, email, password, phone } = req.body ?? {}
  if (!name || !email || !password || !phone) {
    throw httpError(400, 'Name, email, password, and phone are required.')
  }
  if (String(password).length < 8) throw httpError(400, 'Password must be at least 8 characters.')

  const user = await User.create({ name, email, password, phone, role: 'patient' })
  return res.status(201).json({ message: 'Patient account created.', user: publicUser(user) })
})

router.post('/auth/login', async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase()
  const password = String(req.body?.password ?? '')
  if (!email || !password) throw httpError(400, 'Email and password are required.')

  const user = await User.findOne({ email }).select('+password')
  if (!user || !(await user.comparePassword(password))) {
    throw httpError(401, 'Email or password is incorrect.')
  }
  return res.json({ token: createToken(user), user: publicUser(user) })
})

router.get('/doctors', async (req, res) => {
  const cacheKey = 'doctors:available'
  let doctors = doctorCache.get(cacheKey)
  if (!doctors) {
    doctors = (await Doctor.find({ isAvailable: true }).sort({ name: 1 }).lean()).map(normalizeDoctor)
    doctorCache.set(cacheKey, doctors)
    res.set('X-Cache', 'MISS')
  } else {
    res.set('X-Cache', 'HIT')
  }
  return res.json({ doctors })
})

router.get('/doctors/:doctorId', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.doctorId)) throw httpError(400, 'Invalid doctor ID.')
  const cacheKey = `doctor:${req.params.doctorId}`
  let doctor = doctorCache.get(cacheKey)
  if (!doctor) {
    const found = await Doctor.findById(req.params.doctorId).lean()
    if (!found) throw httpError(404, 'Doctor not found.')
    doctor = normalizeDoctor(found)
    doctorCache.set(cacheKey, doctor)
  }
  return res.json({ doctor })
})

router.post('/doctors', authGuard, authorize('admin'), async (req, res) => {
  const doctor = await Doctor.create({
    name: req.body?.name,
    specialization: req.body?.specialization,
    consultationFee: req.body?.consultationFee,
    isAvailable: req.body?.isAvailable ?? true,
  })
  doctorCache.del('doctors:available')
  return res.status(201).json({ doctor: normalizeDoctor(doctor) })
})

router.patch('/doctors/:id', authGuard, authorize('doctor'), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw httpError(400, 'Invalid doctor ID.')
  if (typeof req.body?.isAvailable !== 'boolean') throw httpError(400, 'isAvailable must be a Boolean.')
  const account = await User.findById(req.user.id).select('doctorId').lean()
  if (!account?.doctorId) throw httpError(409, 'This doctor account is not linked to a doctor profile.')
  if (account.doctorId.toString() !== req.params.id) {
    throw httpError(403, 'You can only update your own doctor profile.')
  }
  const doctor = await Doctor.findByIdAndUpdate(req.params.id, { isAvailable: req.body.isAvailable }, {
    new: true,
    runValidators: true,
  })
  if (!doctor) throw httpError(404, 'Doctor not found.')
  doctorCache.del('doctors:available')
  return res.json({ doctor: normalizeDoctor(doctor) })
})

router.post('/appointments', authGuard, authorize('patient'), async (req, res) => {
  const { doctorId, date, timeSlot } = req.body ?? {}
  const visitType = req.body?.visitType ?? 'in-person'
  const appointmentDate = new Date(`${date}T00:00:00.000Z`)

  const doctor = await Doctor.findById(doctorId)
  if (!doctor || !doctor.isAvailable) throw httpError(400, 'Doctor does not exist or is not available.')
  const existingAppointment = await Appointment.findOne({
    doctorId,
    date: appointmentDate,
    timeSlot,
    status: { $ne: 'cancelled' },
  }).select('_id').lean()
  if (existingAppointment) throw httpError(409, 'That doctor and time slot are already booked.')

  const fee = Math.round(doctor.consultationFee * (visitType === 'video' ? 0.8 : 1))
  const appointmentNo = `MS-${Date.now()}-${crypto.randomInt(100000, 1000000)}`
  const slotKey = `${doctor._id}:${date}:${timeSlot}`
  const appointment = await Appointment.create({
    appointmentNo,
    patientId: req.user.id,
    doctorId: doctor._id,
    date: appointmentDate,
    timeSlot,
    visitType,
    fee,
    slotKey,
  })
  await appointment.populate('doctorId', 'name specialization')
  appointmentEvents.emit('appointment-booked', {
    appointmentNo,
    doctorName: doctor.name,
    date,
    timeSlot,
  })
  return res.status(201).json({ appointment })
})

router.get('/appointments/my', authGuard, authorize('patient'), async (req, res) => {
  const appointments = await Appointment.find({ patientId: req.user.id })
    .populate('doctorId', 'name specialization')
    .sort({ date: -1, timeSlot: 1 })
  return res.json({ appointments })
})

router.patch('/appointments/:id/cancel', authGuard, async (req, res) => {
  const appointmentId = mongoose.isValidObjectId(req.params.id)
    ? { _id: req.params.id }
    : { appointmentNo: req.params.id }
  const appointment = await Appointment.findOne(appointmentId)
  if (!appointment) throw httpError(404, 'Appointment not found.')
  if (appointment.patientId.toString() !== req.user.id) {
    throw httpError(403, 'You can only cancel your own appointment.')
  }
  if (appointment.status !== 'booked') throw httpError(400, 'Only booked appointments can be cancelled.')
  appointment.status = 'cancelled'
  appointment.slotKey = undefined
  await appointment.save()
  return res.json({ message: 'Appointment cancelled.', appointment })
})

router.get('/appointments/doctor', authGuard, authorize('doctor'), async (req, res) => {
  const account = await User.findById(req.user.id).select('doctorId').lean()
  if (!account?.doctorId) throw httpError(409, 'This doctor account is not linked to a doctor profile.')
  const appointments = await Appointment.find({ doctorId: account.doctorId })
    .populate('patientId', 'name phone')
    .sort({ date: 1, timeSlot: 1 })
  return res.json({ appointments })
})

router.patch('/appointments/:id/status', authGuard, authorize('doctor'), async (req, res) => {
  const account = await User.findById(req.user.id).select('doctorId').lean()
  if (!account?.doctorId) throw httpError(409, 'This doctor account is not linked to a doctor profile.')
  const appointmentId = mongoose.isValidObjectId(req.params.id)
    ? { _id: req.params.id }
    : { appointmentNo: req.params.id }
  const appointment = await Appointment.findOne({ ...appointmentId, doctorId: account.doctorId })
  if (!appointment) throw httpError(404, 'Appointment not found.')
  const expectedNextStatus = transitions[appointment.status]
  if (!expectedNextStatus || req.body?.status !== expectedNextStatus) {
    throw httpError(400, 'Appointment status can only move to its next visit stage.')
  }
  appointment.status = expectedNextStatus
  await appointment.save()
  return res.json({ appointment })
})

router.delete('/admin/cache', authGuard, authorize('admin'), (req, res) => {
  doctorCache.flushAll()
  return res.json({ message: 'Doctor cache cleared.' })
})

router.get('/admin/metrics', authGuard, authorize('admin'), (req, res) => {
  return res.json({
    doctorCache: doctorCache.getStats(),
    backgroundAppointments: { ...backgroundWorkMetrics },
  })
})

app.use('/api/v1', async (req, res, next) => {
  if (req.path === '/health' || req.method === 'OPTIONS') return next()
  try {
    await databaseReadyPromise
    return next()
  } catch (error) {
    return next(error)
  }
})

app.use('/api/v1', router)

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

let server

async function start() {
  if (isProduction && !process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET must be set when NODE_ENV=production.')
  }
  databaseReadyPromise = (async () => {
    await connectDatabase()
    await Promise.all([User.init(), Doctor.init(), Appointment.init()])
    if (!isProduction) await seedDevelopmentData()
    databaseReady = true
  })()

  await new Promise((resolve, reject) => {
    server = app.listen(port, resolve)
    server.once('error', reject)
  })
  console.info(`MediSlot API listening at http://localhost:${port}; waiting for MongoDB initialization.`)
  await databaseReadyPromise
  console.info('MediSlot database and demo data are ready.')
}

async function shutdown() {
  if (server) await new Promise((resolve) => server.close(resolve))
  await closeDatabase()
}

process.once('SIGINT', () => shutdown().finally(() => process.exit(0)))
process.once('SIGTERM', () => shutdown().finally(() => process.exit(0)))

start().catch(async (error) => {
  console.error('MediSlot API failed to start.', error)
  if (server) await new Promise((resolve) => server.close(resolve))
  await closeDatabase()
  process.exitCode = 1
})
