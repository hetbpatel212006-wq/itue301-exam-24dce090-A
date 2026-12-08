const statusColors = {
  booked: 'blue',
  'checked-in': 'teal',
  'in-consultation': 'orange',
  completed: 'green',
  cancelled: 'grey',
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`)
  if (Number.isNaN(date.getTime())) return String(value)
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}

export function AppointmentCard({
  appointmentNo,
  doctorName,
  date,
  timeSlot,
  visitType,
  status,
  fee,
  onCancel,
}) {
  const statusClass = statusColors[status] ?? 'grey'

  return (
    <article className="appointment-card">
      <div className="appointment-card-top">
        <div>
          <p className="eyebrow">Appointment {appointmentNo}</p>
          <h3>Dr. {doctorName}</h3>
        </div>
        <span className={`status-pill status-${statusClass}`}>{status}</span>
      </div>
      <div className="appointment-details">
        <div><span>Date</span><strong>{formatDate(date)}</strong></div>
        <div><span>Time</span><strong>{timeSlot}</strong></div>
        <div><span>Visit type</span><strong>{visitType === 'video' ? 'Video visit' : 'In-person'}</strong></div>
        <div><span>Fee</span><strong>₹{Number(fee).toLocaleString('en-IN')}</strong></div>
      </div>
      <div className="appointment-card-footer">
        {visitType === 'video' && <span className="video-tag">VIDEO</span>}
        {status === 'booked' && (
          <button type="button" className="text-button cancel-button" onClick={() => onCancel?.(appointmentNo)}>
            Cancel
          </button>
        )}
      </div>
    </article>
  )
}
