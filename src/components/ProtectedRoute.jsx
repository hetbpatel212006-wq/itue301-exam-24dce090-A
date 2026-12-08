import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'

export function ProtectedRoute({ children, requiredRole }) {
  const { token, role } = useAuth()
  const location = useLocation()

  if (!token) return <Navigate to="/" replace state={{ from: location }} />
  if (requiredRole && role !== requiredRole) return <Navigate to="/my-appointments" replace />
  return children
}
