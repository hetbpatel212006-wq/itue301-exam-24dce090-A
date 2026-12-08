import { appointmentEvents, backgroundWorkMetrics } from '../events/appointmentEvents.js'

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

async function sendReminder({ appointmentNo, doctorName, date, timeSlot }) {
  const details = `appointment=${appointmentNo} doctor=${doctorName} date=${date} timeSlot=${timeSlot}`
  console.info(`[REMINDER] start ${new Date().toISOString()} ${details}`)
  await delay(2000)
  backgroundWorkMetrics.completed += 1
  backgroundWorkMetrics.lastProcessedAppointmentNo = appointmentNo
  backgroundWorkMetrics.lastCompletedAt = new Date().toISOString()
  console.info(`[REMINDER] done ${new Date().toISOString()} ${details}`)
}

appointmentEvents.on('appointment-booked', (appointment) => {
  backgroundWorkMetrics.accepted += 1
  void sendReminder(appointment).catch((error) => {
    backgroundWorkMetrics.failed += 1
    const appointmentNo = appointment?.appointmentNo ?? 'unknown'
    console.error(`[REMINDER] failed ${new Date().toISOString()} appointment=${appointmentNo}`, error)
  })
})
