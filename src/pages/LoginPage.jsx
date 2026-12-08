import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { getErrorMessage } from '../api.js'

export function LoginPage() {
  const { token, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  if (token) return <Navigate to="/book" replace />

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const session = await login({ email, password })
      navigate(location.state?.from?.pathname ?? (session.role === 'doctor' ? '/doctor' : '/book'), { replace: true })
    } catch (loginError) {
      setError(getErrorMessage(loginError))
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="auth-layout">
      <div className="auth-story">
        <p className="eyebrow">Care, without the waiting room</p>
        <h1>Your health deserves<br /><span>time and attention.</span></h1>
        <p>Find the right specialist, reserve a time that works, and keep every visit in one place.</p>
        <div className="story-note"><span className="story-dot" /> Trusted care, thoughtfully scheduled</div>
      </div>
      <div className="form-panel login-panel">
        <div className="panel-icon" aria-hidden="true">✳</div>
        <p className="eyebrow">Welcome to MediSlot</p>
        <h2>Sign in to continue</h2>
        <p className="muted">Your next step toward feeling better starts here.</p>
        <form className="stacked-form" onSubmit={handleSubmit}>
          <label>Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="you@example.com" /></label>
          <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required placeholder="Enter your password" /></label>
          {error && <p className="error-message" role="alert">{error}</p>}
          <button type="submit" className="primary-button" disabled={loading}>{loading ? 'Signing in…' : 'Sign in'} <span aria-hidden="true">→</span></button>
        </form>
        {location.state?.message && <p className="success-message signup-message" role="status">{location.state.message}</p>}
        <p className="signup-prompt">New to MediSlot? <Link to="/register">Create an account</Link></p>
        <p className="secure-note"><span aria-hidden="true">⌑</span> Your health information stays private and secure.</p>
      </div>
    </section>
  )
}
