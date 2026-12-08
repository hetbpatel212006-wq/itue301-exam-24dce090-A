import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { apiRequest } from '../api.js'

const AuthContext = createContext(null)

function readStoredAuth() {
  try {
    const stored = JSON.parse(localStorage.getItem('medislot-auth') ?? 'null')
    if (stored?.token && stored?.user) {
      return { user: stored.user, token: stored.token, role: stored.user.role ?? stored.role }
    }
  } catch {
    localStorage.removeItem('medislot-auth')
  }
  return { user: null, token: null, role: null }
}

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(readStoredAuth)

  const login = useCallback(async (credentials) => {
    const response = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    })
    const user = response?.user
    const token = response?.token
    if (!user || !token) throw new Error('The server returned an invalid login response.')
    const nextAuth = { user, token, role: user.role }
    localStorage.setItem('medislot-auth', JSON.stringify(nextAuth))
    setAuth(nextAuth)
    return nextAuth
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem('medislot-auth')
    setAuth({ user: null, token: null, role: null })
  }, [])

  const value = useMemo(() => ({ ...auth, login, logout }), [auth, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider.')
  return context
}
