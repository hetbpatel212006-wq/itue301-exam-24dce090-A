import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppointmentCard } from '../components/AppointmentCard.jsx'
import { apiRequest, getErrorMessage } from '../api.js'
import { filterAppointments } from '../appointmentFilters.js'
import { useAuth } from '../context/AuthContext.jsx'

export function MyAppointmentsPage() {
  const { token, logout } = useAuth()
  const navigate = useNavigate()
  const [appointments, setAppointments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [visitTypeFilter, setVisitTypeFilter] = useState('All')

  const loadAppointments = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await apiRequest('/appointments/my', { token })
      setAppointments(Array.isArray(response) ? response : response?.appointments ?? [])
    } catch (fetchError) {
      if (fetchError.status === 401) {
        logout()
        navigate('/', { replace: true })
      } else {
        setError('Unable to load your appointments. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }, [token, logout, navigate])

  useEffect(() => { loadAppointments() }, [loadAppointments])

  async function cancelAppointment(appointmentNo) {
    try {
      const response = await apiRequest(`/appointments/${encodeURIComponent(appointmentNo)}/cancel`, { method: 'PATCH', token })
      const updatedAppointment = response?.appointment
      if (!updatedAppointment) throw new Error('The server did not return the updated appointment.')
      setAppointments((current) => current.map((appointment) => (
        appointment.appointmentNo === appointmentNo
          ? {
              ...appointment,
              ...updatedAppointment,
              doctorId: updatedAppointment.doctorId?.name ? updatedAppointment.doctorId : appointment.doctorId,
            }
          : appointment
      )))
    } catch (cancelError) {
      if (cancelError.status === 401) {
        logout()
        navigate('/', { replace: true })
      } else {
        setError(getErrorMessage(cancelError))
      }
    }
  }

  const filteredAppointments = filterAppointments(appointments, statusFilter, visitTypeFilter)

  return (
    <section className="content-page">
      <div className="page-heading">
        <div><p className="eyebrow">Your care, all in one place</p><h1>My appointments</h1><p className="muted">Keep track of upcoming visits and your care journey.</p></div>
        <span className="appointment-count">{appointments.length} {appointments.length === 1 ? 'visit' : 'visits'}</span>
      </div>
      {loading ? <div className="loading-state">Loading your appointments…</div> : error ? <p className="error-message" role="alert">{error}</p> : appointments.length === 0 ? (
        <div className="empty-state"><span className="empty-icon" aria-hidden="true">✳</span><h2>No appointments yet</h2><p className="muted">When you book a visit, it will appear here.</p></div>
      ) : (
        <>
          <div className="appointment-filters">
            <label>Status
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                {['All', 'booked', 'checked-in', 'in-consultation', 'completed', 'cancelled'].map((status) => (
                  <option key={status} value={status}>{status === 'All' ? 'All statuses' : status}</option>
                ))}
              </select>
            </label>
            <label>Visit type
              <select value={visitTypeFilter} onChange={(event) => setVisitTypeFilter(event.target.value)}>
                <option value="All">All visit types</option>
                <option value="in-person">In-person</option>
                <option value="video">Video</option>
              </select>
            </label>
          </div>
          {filteredAppointments.length === 0 ? (
            <div className="empty-state"><h2>No matching appointments</h2><p className="muted">Try changing or clearing the filters.</p></div>
          ) : (
            <div className="appointment-list">
              {filteredAppointments.map((appointment) => {
                const doctorName = appointment.doctorName ?? appointment.doctorId?.name ?? appointment.doctor?.name ?? 'Your doctor'
                return <AppointmentCard key={appointment._id ?? appointment.appointmentNo} {...appointment} doctorName={doctorName} onCancel={cancelAppointment} />
              })}
            </div>
          )}
        </>
      )}
    </section>
  )
}
