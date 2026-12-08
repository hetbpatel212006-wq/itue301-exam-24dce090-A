import { useEffect, useMemo, useState } from 'react'
import { apiRequest, getErrorMessage } from '../api.js'
import { useAuth } from '../context/AuthContext.jsx'

const timeSlots = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30']

export function BookAppointmentPage() {
  const { token } = useAuth()
  const [doctors, setDoctors] = useState([])
  const [doctorId, setDoctorId] = useState('')
  const [date, setDate] = useState('')
  const [timeSlot, setTimeSlot] = useState('')
  const [visitType, setVisitType] = useState('in-person')
  const [loadingDoctors, setLoadingDoctors] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    apiRequest('/doctors')
      .then((response) => {
        const list = Array.isArray(response) ? response : response?.doctors ?? []
        if (active) setDoctors(list.filter((doctor) => doctor.isAvailable !== false))
      })
      .catch((fetchError) => { if (active) setError(getErrorMessage(fetchError)) })
      .finally(() => { if (active) setLoadingDoctors(false) })
    return () => { active = false }
  }, [])

  const selectedDoctor = doctors.find((doctor) => String(doctor._id ?? doctor.id) === doctorId)
  const payableFee = useMemo(() => {
    if (!selectedDoctor) return null
    const consultationFee = Number(selectedDoctor.consultationFee)
    return visitType === 'video' ? Math.round(consultationFee * 0.8) : consultationFee
  }, [selectedDoctor, visitType])

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    setSubmitting(true)
    try {
      const response = await apiRequest('/appointments', {
        method: 'POST',
        token,
        body: JSON.stringify({ doctorId, date, timeSlot, visitType }),
      })
      setSuccess(`Appointment ${response?.appointment?.appointmentNo ?? response?.appointmentNo ?? ''} booked successfully.`.trim())
      setDoctorId('')
      setDate('')
      setTimeSlot('')
      setVisitType('in-person')
    } catch (bookingError) {
      setError(getErrorMessage(bookingError))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="content-page booking-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">A little time for your health</p>
          <h1>Book an appointment</h1>
          <p className="muted">Choose your specialist and a time that works for you.</p>
        </div>
        <div className="heading-stamp"><span>✳</span> Care starts<br />with a visit</div>
      </div>
      <div className="booking-layout">
        <form className="form-panel booking-form" onSubmit={handleSubmit}>
          <div className="section-title"><span className="step-number">01</span><div><h2>Appointment details</h2><p className="muted">All fields are required</p></div></div>
          <label>Choose a doctor
            <select value={doctorId} onChange={(event) => setDoctorId(event.target.value)} required disabled={loadingDoctors}>
              <option value="">{loadingDoctors ? 'Loading doctors…' : 'Select a specialist'}</option>
              {doctors.map((doctor) => <option key={doctor._id ?? doctor.id} value={doctor._id ?? doctor.id}>Dr. {doctor.name} · {doctor.specialization}</option>)}
            </select>
          </label>
          {!loadingDoctors && doctors.length === 0 && !error && <p className="muted">No doctors are currently available.</p>}
          <div className="field-row">
            <label>Appointment date<input type="date" value={date} min={new Date().toISOString().slice(0, 10)} onChange={(event) => setDate(event.target.value)} required /></label>
            <label>Time slot
              <select value={timeSlot} onChange={(event) => setTimeSlot(event.target.value)} required>
                <option value="">Select a time</option>
                {timeSlots.map((slot) => <option key={slot} value={slot}>{slot}</option>)}
              </select>
            </label>
          </div>
          <fieldset className="visit-options">
            <legend>How would you like to meet?</legend>
            <label className={`visit-option ${visitType === 'in-person' ? 'selected' : ''}`}>
              <input type="radio" name="visitType" value="in-person" checked={visitType === 'in-person'} onChange={(event) => setVisitType(event.target.value)} />
              <span className="visit-icon" aria-hidden="true">⌂</span><span><strong>In-person</strong><small>At the clinic</small></span>
            </label>
            <label className={`visit-option ${visitType === 'video' ? 'selected' : ''}`}>
              <input type="radio" name="visitType" value="video" checked={visitType === 'video'} onChange={(event) => setVisitType(event.target.value)} />
              <span className="visit-icon" aria-hidden="true">▣</span><span><strong>Video visit</strong><small>From your home</small></span>
            </label>
          </fieldset>
          {error && <p className="error-message" role="alert">{error}</p>}
          {success && <p className="success-message" role="status">{success}</p>}
          <button className="primary-button" type="submit" disabled={submitting || loadingDoctors || !selectedDoctor}>{submitting ? 'Confirming…' : 'Confirm appointment'} <span aria-hidden="true">→</span></button>
        </form>
        <aside className="booking-aside">
          <div className="fee-card">
            <p className="eyebrow">Your visit summary</p>
            {selectedDoctor ? (
              <>
                <h3>Dr. {selectedDoctor.name}</h3>
                <p className="muted">{selectedDoctor.specialization}</p>
                <div className="fee-divider" />
                <div className="fee-line"><span>{visitType === 'video' ? 'Video consultation' : 'Consultation fee'}</span><strong>₹{payableFee.toLocaleString('en-IN')}</strong></div>
                <p className="payable-fee">Payable fee: <strong>₹{payableFee.toLocaleString('en-IN')}</strong></p>
                {visitType === 'video' && <p className="discount-note">Video visits are 20% less than the in-clinic fee.</p>}
              </>
            ) : (
              <div className="fee-empty"><span aria-hidden="true">↗</span><p>Select a doctor to see your payable fee.</p></div>
            )}
          </div>
          <div className="help-card"><span className="help-icon" aria-hidden="true">i</span><div><strong>Need a hand?</strong><p>Our clinic team is happy to help you find the right care.</p></div></div>
        </aside>
      </div>
    </section>
  )
}
