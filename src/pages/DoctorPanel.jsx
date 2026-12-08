import { useCallback, useEffect, useState } from 'react'
import { apiRequest, getErrorMessage } from '../api.js'
import { useAuth } from '../context/AuthContext.jsx'

const nextStatus = {
  booked: { label: 'Check in', value: 'checked-in' },
  'checked-in': { label: 'Start visit', value: 'in-consultation' },
  'in-consultation': { label: 'Complete visit', value: 'completed' },
}

export default function DoctorPanel() {
  const { token } = useAuth()
  const [appointments, setAppointments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadAppointments = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await apiRequest('/appointments/doctor', { token })
      setAppointments(Array.isArray(response) ? response : response?.appointments ?? [])
    } catch (fetchError) {
      setError(getErrorMessage(fetchError))
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => { loadAppointments() }, [loadAppointments])

  async function updateStatus(appointmentNo, status) {
    try {
      await apiRequest(`/appointments/${encodeURIComponent(appointmentNo)}/status`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ status }),
      })
      await loadAppointments()
    } catch (updateError) {
      setError(getErrorMessage(updateError))
    }
  }

  return (
    <section className="content-page">
      <div className="page-heading"><div><p className="eyebrow">Your clinic at a glance</p><h1>Doctor panel</h1><p className="muted">Move each visit through its next step.</p></div></div>
      {loading ? <div className="loading-state">Loading today's appointments…</div> : error ? <p className="error-message" role="alert">{error}</p> : appointments.length === 0 ? (
        <div className="empty-state"><span className="empty-icon" aria-hidden="true">✳</span><h2>No appointments to show</h2><p className="muted">Your scheduled visits will appear here.</p></div>
      ) : (
        <div className="doctor-appointment-list">
          {appointments.map((appointment) => {
            const transition = nextStatus[appointment.status]
            return (
              <article className="doctor-appointment" key={appointment._id ?? appointment.appointmentNo}>
                <div><p className="eyebrow">{appointment.timeSlot} · {appointment.appointmentNo}</p><h3>{appointment.patientName ?? appointment.patientId?.name ?? 'Patient'}</h3><p className="muted">{appointment.visitType === 'video' ? 'Video visit' : 'In-person visit'} · {appointment.status}</p></div>
                {transition && <button className="secondary-button" type="button" onClick={() => updateStatus(appointment.appointmentNo, transition.value)}>{transition.label} →</button>}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
