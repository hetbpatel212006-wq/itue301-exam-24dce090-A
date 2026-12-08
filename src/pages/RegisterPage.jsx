import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { apiRequest, getErrorMessage } from '../api.js'
import { useAuth } from '../context/AuthContext.jsx'

export function RegisterPage() {
  const { token } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  if (token) return <Navigate to="/book" replace />

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)
    try {
      await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, phone, password, role: 'patient' }),
      })
      navigate('/', { replace: true, state: { message: 'Account created. Sign in to book your first appointment.' } })
    } catch (registrationError) {
      setError(getErrorMessage(registrationError))
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="auth-layout">
      <div className="auth-story">
        <p className="eyebrow">A better way to manage your care</p>
        <h1>Make room for<br /><span>feeling better.</span></h1>
        <p>Create your patient account to book visits with specialists and keep your appointments close at hand.</p>
        <div className="story-note"><span className="story-dot" /> Your care journey, in one place</div>
      </div>
      <div className="form-panel register-panel">
        <p className="eyebrow">Get started with MediSlot</p>
        <h2>Create your account</h2>
        <p className="muted">A few details, then you're on your way.</p>
        <form className="stacked-form" onSubmit={handleSubmit}>
          <label>Full name<input type="text" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required placeholder="Your name" /></label>
          <label>Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="you@example.com" /></label>
          <label>Phone number<input type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} required placeholder="+91 98765 43210" /></label>
          <div className="field-row">
            <label>Password<input type="password" autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required placeholder="At least 8 characters" /></label>
            <label>Confirm password<input type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required placeholder="Re-enter password" /></label>
          </div>
          {error && <p className="error-message" role="alert">{error}</p>}
          <button type="submit" className="primary-button" disabled={loading}>{loading ? 'Creating account…' : 'Create patient account'} <span aria-hidden="true">→</span></button>
        </form>
        <p className="signup-prompt">Already have an account? <Link to="/">Sign in</Link></p>
        <p className="secure-note"><span aria-hidden="true">⌑</span> Your health information stays private and secure.</p>
      </div>
    </section>
  )
}
