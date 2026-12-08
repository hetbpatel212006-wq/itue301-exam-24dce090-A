import React, { Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext.jsx'
import { ProtectedRoute } from './components/ProtectedRoute.jsx'
import { NavBar } from './components/NavBar.jsx'
import { LoginPage } from './pages/LoginPage.jsx'
import { RegisterPage } from './pages/RegisterPage.jsx'
import { BookAppointmentPage } from './pages/BookAppointmentPage.jsx'
import { MyAppointmentsPage } from './pages/MyAppointmentsPage.jsx'
import './style.css'

const DoctorPanel = lazy(() => import('./pages/DoctorPanel.jsx'))

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <NavBar />
        <main className="page-shell">
          <Suspense fallback={<div className="loading-state">Loading doctor tools…</div>}>
            <Routes>
              <Route path="/" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/book" element={<ProtectedRoute><BookAppointmentPage /></ProtectedRoute>} />
              <Route path="/my-appointments" element={<ProtectedRoute><MyAppointmentsPage /></ProtectedRoute>} />
              <Route path="/doctor" element={<ProtectedRoute requiredRole="doctor"><DoctorPanel /></ProtectedRoute>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>
      </BrowserRouter>
    </AuthProvider>
  )
}

createRoot(document.getElementById('root')).render(<App />)
