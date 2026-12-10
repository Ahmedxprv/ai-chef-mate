import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { get, post, put, tokenStore } from '../services/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [preferences, setPreferences] = useState(null)
  const [status, setStatus] = useState(tokenStore.get() ? 'loading' : 'guest') // loading | authed | guest

  const applySession = useCallback(({ token, user: u, preferences: p }) => {
    if (token) tokenStore.set(token)
    setUser(u)
    setPreferences(p)
    setStatus('authed')
  }, [])

  const logout = useCallback(() => {
    tokenStore.clear()
    setUser(null)
    setPreferences(null)
    setStatus('guest')
  }, [])

  useEffect(() => {
    if (!tokenStore.get()) return
    get('/auth/me')
      .then(({ data }) => applySession(data))
      .catch(() => logout())
  }, [applySession, logout])

  useEffect(() => {
    const onUnauthorized = () => logout()
    window.addEventListener('acm:unauthorized', onUnauthorized)
    return () => window.removeEventListener('acm:unauthorized', onUnauthorized)
  }, [logout])

  const login = useCallback(async (email, password) => {
    const { data } = await post('/auth/login', { email, password })
    applySession(data)
    return data
  }, [applySession])

  const register = useCallback(async (body) => {
    const { data } = await post('/auth/register', body)
    applySession(data)
    return data
  }, [applySession])

  const savePreferences = useCallback(async (patchBody) => {
    const { data } = await put('/preferences', patchBody)
    setPreferences(data)
    return data
  }, [])

  const value = useMemo(() => ({
    user, preferences, status, isAuthed: status === 'authed',
    currency: preferences?.currency || 'USD',
    login, register, logout, applySession, setUser, setPreferences, savePreferences,
  }), [user, preferences, status, login, register, logout, applySession, savePreferences])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
