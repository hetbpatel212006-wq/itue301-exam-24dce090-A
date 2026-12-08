import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'

export function NavBar() {
  const { user, role, token, logout } = useAuth()

  return (
    <header className="site-header">
      <Link className="brand" to="/">
        <span className="brand-mark" aria-hidden="true">M</span>
        <span>MediSlot<span className="brand-period">.</span></span>
      </Link>
      <nav className="main-nav" aria-label="Main navigation">
        {token ? (
          <>
            <NavLink to="/book">Book appointment</NavLink>
            <NavLink to="/my-appointments">My appointments</NavLink>
            {role === 'doctor' && <NavLink to="/doctor">Doctor panel</NavLink>}
            <span className="welcome-label">Hi, {user?.name?.split(' ')[0] ?? 'there'}</span>
            <button type="button" className="nav-logout" onClick={logout}>Log out</button>
          </>
        ) : (
          <Link className="nav-login" to="/">Patient login <span aria-hidden="true">→</span></Link>
        )}
      </nav>
    </header>
  )
}
