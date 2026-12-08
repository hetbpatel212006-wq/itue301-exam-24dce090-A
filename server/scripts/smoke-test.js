import 'dotenv/config'
import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'

const baseUrl = process.env.API_URL ?? 'http://127.0.0.1:5000/api/v1'

async function request(path, { token, ...options } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })
  const body = await response.json().catch(() => null)
  return { response, body }
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function main() {
  const missingRoute = await request('/not-a-route')
  assert(
    missingRoute.response.status === 404
      && missingRoute.body?.success === false
      && typeof missingRoute.body?.message === 'string',
    'Unknown routes must return a structured 404 response.',
  )

  const unauthenticated = await request('/appointments/my')
  assert(
    unauthenticated.response.status === 401 && unauthenticated.body?.success === false,
    'Protected routes must reject requests without a Bearer token.',
  )

  const adminLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@medislot.local', password: 'Admin123!' }),
  })
  assert(adminLogin.response.ok, `Admin login failed: ${adminLogin.body?.message}`)
  const adminToken = adminLogin.body.token
  const adminClaims = jwt.decode(adminToken)
  assert(
    adminClaims?.id && adminClaims.role === 'admin' && adminClaims.exp - adminClaims.iat === 3600,
    'Admin JWT must contain id and role and expire in one hour.',
  )
  assert(!adminLogin.body.user.password && !adminLogin.body.user.passwordHash, 'Login must not expose a password hash.')

  await request('/admin/cache', { method: 'DELETE', token: adminToken })
  const coldStart = performance.now()
  const coldDoctors = await request('/doctors')
  const coldMs = performance.now() - coldStart
  assert(coldDoctors.response.ok && coldDoctors.body.doctors.length, 'Doctor list is empty or unavailable.')
  assert(coldDoctors.response.headers.get('x-cache') === 'MISS', 'The first doctor list request must be a cache MISS.')

  const warmStart = performance.now()
  const warmDoctors = await request('/doctors')
  const warmMs = performance.now() - warmStart
  assert(warmDoctors.response.ok, 'Cached doctor list request failed.')
  assert(warmDoctors.response.headers.get('x-cache') === 'HIT', 'The repeated doctor list request must be a cache HIT.')

  const email = `smoke-${Date.now()}@medislot.local`
  const patientPassword = 'SmokeTest123!'
  const register = await request('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Smoke Test Patient',
      email,
      password: patientPassword,
      phone: '9999000000',
      role: 'doctor',
    }),
  })
  assert(register.response.status === 201, `Patient registration failed: ${register.body?.message}`)
  assert(register.body.user.role === 'patient', 'Registration must always create a patient account.')
  assert(!register.body.user.password && !register.body.user.passwordHash, 'Registration must not expose a password hash.')

  const patientLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: patientPassword }),
  })
  assert(patientLogin.response.ok, 'Registered patient could not log in.')
  const patientToken = patientLogin.body.token
  const patientClaims = jwt.decode(patientToken)
  assert(
    patientClaims?.id && patientClaims.role === 'patient' && patientClaims.exp - patientClaims.iat === 3600,
    'Patient JWT must contain id and role and expire in one hour.',
  )
  const invalidTokenResponse = await request('/appointments/my', { token: 'not-a-valid-jwt' })
  assert(invalidTokenResponse.response.status === 401, 'Invalid Bearer tokens must be rejected.')
  const expiredToken = jwt.sign(
    { id: patientClaims.id, role: 'patient' },
    process.env.JWT_SECRET ?? 'local-development-only-secret-change-before-deploy',
    { expiresIn: -1 },
  )
  const expiredTokenResponse = await request('/appointments/my', { token: expiredToken })
  assert(expiredTokenResponse.response.status === 401, 'Expired Bearer tokens must be rejected.')

  const testDate = new Date()
  testDate.setUTCDate(testDate.getUTCDate() + 1 + crypto.randomInt(3650))
  const date = testDate.toISOString().slice(0, 10)
  const testSlots = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30']
  const slotIndex = crypto.randomInt(testSlots.length)
  const doctor = coldDoctors.body.doctors[0]
  const appointmentInput = {
    doctorId: doctor._id,
    date,
    timeSlot: testSlots[slotIndex],
    visitType: 'video',
    fee: 1,
  }
  const invalidBooking = await request('/appointments', {
    method: 'POST',
    body: JSON.stringify({ ...appointmentInput, doctorId: 'not-an-object-id' }),
  })
  assert(
    invalidBooking.response.status === 400 && invalidBooking.body?.success === false,
    'Appointment validation must reject an invalid doctor ID before authentication or database work.',
  )
  const missingDoctorBooking = await request('/appointments', {
    method: 'POST',
    token: patientToken,
    body: JSON.stringify({ ...appointmentInput, doctorId: new mongoose.Types.ObjectId().toString() }),
  })
  assert(missingDoctorBooking.response.status === 400, 'A non-existent doctor must return 400.')

  const doctorLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'doctor@medislot.local', password: 'Doctor123!' }),
  })
  assert(doctorLogin.response.ok, 'Demo doctor could not log in.')
  const doctorToken = doctorLogin.body.token
  const doctorId = String(doctorLogin.body.user.doctorId)

  const patientDoctorPatch = await request(`/doctors/${doctorId}`, {
    method: 'PATCH',
    token: patientToken,
    body: JSON.stringify({ isAvailable: false }),
  })
  assert(patientDoctorPatch.response.status === 403, 'Patient must not update doctor availability.')
  const doctorUnavailable = await request(`/doctors/${doctorId}`, {
    method: 'PATCH',
    token: doctorToken,
    body: JSON.stringify({ isAvailable: false }),
  })
  assert(doctorUnavailable.response.ok && doctorUnavailable.body.doctor.isAvailable === false, 'Doctor could not disable availability.')
  const unavailableBooking = await request('/appointments', {
    method: 'POST',
    token: patientToken,
    body: JSON.stringify(appointmentInput),
  })
  assert(unavailableBooking.response.status === 400, 'An unavailable doctor must return 400.')
  const unavailableList = await request('/doctors')
  assert(
    unavailableList.response.ok
      && unavailableList.response.headers.get('x-cache') === 'MISS'
      && !unavailableList.body.doctors.some((entry) => entry._id === doctorId),
    'Unavailable doctors must be removed from the public directory.',
  )
  const doctorAvailable = await request(`/doctors/${doctorId}`, {
    method: 'PATCH',
    token: doctorToken,
    body: JSON.stringify({ isAvailable: true }),
  })
  assert(doctorAvailable.response.ok && doctorAvailable.body.doctor.isAvailable === true, 'Doctor could not restore availability.')
  const availableList = await request('/doctors')
  assert(
    availableList.response.ok
      && availableList.response.headers.get('x-cache') === 'MISS'
      && availableList.body.doctors.some((entry) => entry._id === doctorId),
    'Restored doctors must reappear in the public directory.',
  )
  const warmAvailableList = await request('/doctors')
  assert(
    warmAvailableList.response.ok && warmAvailableList.response.headers.get('x-cache') === 'HIT',
    'Doctor list cache warm-up failed.',
  )

  const booked = await request('/appointments', {
    method: 'POST',
    token: patientToken,
    body: JSON.stringify(appointmentInput),
  })
  assert(booked.response.status === 201, `Booking failed: ${booked.body?.message}`)
  assert(booked.body.appointment.fee === Math.round(doctor.consultationFee * 0.8), 'Video consultation fee is incorrect.')
  const patientAppointments = await request('/appointments/my', { token: patientToken })
  assert(patientAppointments.response.ok && patientAppointments.body.appointments.length === 1, 'Patient appointments could not be loaded.')

  const conflict = await request('/appointments', {
    method: 'POST',
    token: patientToken,
    body: JSON.stringify(appointmentInput),
  })
  assert(conflict.response.status === 409, 'Duplicate doctor/time booking was not rejected.')

  const appointmentNo = booked.body.appointment.appointmentNo
  const doctorAppointments = await request('/appointments/doctor', { token: doctorToken })
  assert(
    doctorAppointments.response.ok
      && doctorAppointments.body.appointments.some((appointment) => appointment.appointmentNo === appointmentNo),
    'Doctor appointments could not be loaded.',
  )
  for (const status of ['checked-in', 'in-consultation', 'completed']) {
    const update = await request(`/appointments/${appointmentNo}/status`, {
      method: 'PATCH',
      token: doctorToken,
      body: JSON.stringify({ status }),
    })
    assert(update.response.ok, `Doctor could not move visit to ${status}.`)
  }
  const backwardStatus = await request(`/appointments/${appointmentNo}/status`, {
    method: 'PATCH',
    token: doctorToken,
    body: JSON.stringify({ status: 'checked-in' }),
  })
  assert(backwardStatus.response.status === 400, 'Backward status transitions must return 400.')
  const completedCancellation = await request(`/appointments/${appointmentNo}/cancel`, {
    method: 'PATCH',
    token: patientToken,
  })
  assert(completedCancellation.response.status === 400, 'Only booked appointments may be cancelled.')

  const cancelInput = { ...appointmentInput, timeSlot: testSlots[(slotIndex + 1) % testSlots.length] }
  const cancellable = await request('/appointments', {
    method: 'POST',
    token: patientToken,
    body: JSON.stringify(cancelInput),
  })
  assert(cancellable.response.status === 201, 'Could not create cancellation test appointment.')

  const secondEmail = `smoke-owner-${Date.now()}@medislot.local`
  const secondRegister = await request('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Second Smoke Patient',
      email: secondEmail,
      password: patientPassword,
      phone: '9999000001',
    }),
  })
  assert(secondRegister.response.status === 201, 'Could not create the second patient for ownership checks.')
  const secondLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: secondEmail, password: patientPassword }),
  })
  assert(secondLogin.response.ok, 'Second smoke patient could not log in.')
  const forbiddenCancel = await request(`/appointments/${cancellable.body.appointment.appointmentNo}/cancel`, {
    method: 'PATCH',
    token: secondLogin.body.token,
  })
  assert(
    forbiddenCancel.response.status === 403 && forbiddenCancel.body?.success === false,
    "A patient must receive 403 when cancelling another patient's appointment.",
  )

  const cancelled = await request(`/appointments/${cancellable.body.appointment.appointmentNo}/cancel`, {
    method: 'PATCH',
    token: patientToken,
  })
  assert(cancelled.response.ok, 'Patient could not cancel a booked appointment.')
  const rebookedSlot = await request('/appointments', {
    method: 'POST',
    token: secondLogin.body.token,
    body: JSON.stringify(cancelInput),
  })
  assert(rebookedSlot.response.status === 201, 'A cancelled time slot must be bookable by another patient.')

  const metrics = await request('/admin/metrics', { token: adminToken })
  assert(metrics.response.ok, 'Admin metrics request failed.')
  await new Promise((resolve) => setTimeout(resolve, 2100))
  const completedMetrics = await request('/admin/metrics', { token: adminToken })
  assert(completedMetrics.body.doctorCache.hits >= 1, 'Doctor cache did not record a warm read.')
  assert(completedMetrics.body.doctorCache.misses >= 1, 'Doctor cache did not record a cold read.')
  assert(completedMetrics.body.backgroundAppointments.completed >= 1, 'Background appointment work was not processed.')

  console.log(JSON.stringify({
    result: 'PASS',
    checks: [
      'patient account registration and login',
      'appointment rejects missing/unavailable doctors and ignores client fees',
      'video visit fee calculation',
      'duplicate slot prevention',
      'patient cancellation',
      'cancelled slot reuse and 400 transition rules',
      'owner-only cancellation',
      'doctor availability authorization',
      '60-second doctor cache headers and invalidation',
      'structured authentication and route errors',
      'asynchronous reminder processing',
      'missing, invalid, and expired JWT rejection',
      'one-hour id/role JWTs',
      'doctor visit status transitions',
    ],
    doctorListMs: { cold: Number(coldMs.toFixed(2)), warm: Number(warmMs.toFixed(2)) },
    doctorCache: completedMetrics.body.doctorCache,
    backgroundAppointments: completedMetrics.body.backgroundAppointments,
  }, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
