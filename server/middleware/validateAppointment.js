import mongoose from 'mongoose'
import { timeSlots } from '../models.js'

export function validateAppointment(req, res, next) {
  const { doctorId, date, timeSlot, visitType } = req.body ?? {}
  let message

  if (!mongoose.isValidObjectId(doctorId)) {
    message = 'Choose a valid doctor.'
  } else if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    message = 'Date must use YYYY-MM-DD format.'
  } else {
    const appointmentDate = new Date(`${date}T00:00:00.000Z`)
    const today = new Date()
    today.setUTCHours(0, 0, 0, 0)
    if (
      Number.isNaN(appointmentDate.getTime())
      || appointmentDate.toISOString().slice(0, 10) !== date
      || appointmentDate < today
    ) {
      message = 'Choose a valid future appointment date.'
    } else if (!timeSlots.includes(timeSlot)) {
      message = 'Choose one of the available time slots.'
    } else if (visitType !== undefined && !['in-person', 'video'].includes(visitType)) {
      message = 'Visit type must be in-person or video.'
    }
  }

  if (message) return res.status(400).json({ success: false, message })
  return next()
}
