import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'

const { Schema, model } = mongoose
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const phonePattern = /^\d{10}$/
const roles = ['patient', 'doctor', 'admin']
const timeSlots = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30']

const userSchema = new Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, match: emailPattern },
  password: { type: String, required: true, minlength: 8, select: false },
  phone: { type: String, required: true, trim: true, match: phonePattern },
  role: { type: String, required: true, enum: roles, default: 'patient' },
  doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor' },
}, { timestamps: true })

userSchema.pre('save', async function hashPassword() {
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 12)
})

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password)
}

const doctorSchema = new Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  specialization: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  consultationFee: { type: Number, required: true, min: 100, max: 5000 },
  isAvailable: { type: Boolean, required: true, default: true },
}, { timestamps: true })

const appointmentSchema = new Schema({
  appointmentNo: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    match: /^MS-(?:\d{13}-\d{6}|\d{8}-[A-Z0-9]{6})$/,
  },
  patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
  date: { type: Date, required: true },
  timeSlot: { type: String, required: true, enum: timeSlots },
  visitType: { type: String, required: true, enum: ['in-person', 'video'], default: 'in-person' },
  fee: { type: Number, required: true, min: 0 },
  status: {
    type: String,
    required: true,
    enum: ['booked', 'checked-in', 'in-consultation', 'completed', 'cancelled'],
    default: 'booked',
  },
  slotKey: { type: String, unique: true, sparse: true, select: false },
}, { timestamps: true })

appointmentSchema.index({ patientId: 1, date: -1 })
appointmentSchema.index({ doctorId: 1, date: 1, timeSlot: 1 })

export const User = model('User', userSchema, 'User')
export const Doctor = model('Doctor', doctorSchema, 'Doctor')
export const Appointment = model('Appointment', appointmentSchema, 'Appointment')
export { timeSlots }
