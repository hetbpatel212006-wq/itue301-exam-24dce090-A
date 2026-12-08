export function filterAppointments(appointments, statusFilter, visitTypeFilter) {
  return appointments.filter((appointment) => (
    (statusFilter === 'All' || appointment.status === statusFilter)
    && (visitTypeFilter === 'All' || appointment.visitType === visitTypeFilter)
  ))
}
