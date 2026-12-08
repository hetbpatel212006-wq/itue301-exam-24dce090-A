import { EventEmitter } from 'node:events'

export class AppointmentEvents extends EventEmitter {}

export const appointmentEvents = new AppointmentEvents()
export const backgroundWorkMetrics = {
  accepted: 0,
  completed: 0,
  failed: 0,
  lastProcessedAppointmentNo: null,
  lastCompletedAt: null,
}
