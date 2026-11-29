import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ApiError, api, clearAuth, getStoredUser, setAuthSession, updateStoredUser } from '@/lib/api'
import type { User } from '@/types'

interface LoginResponse {
  user: User
  mfaRequired?: boolean
  mfaToken?: string
}

interface LoginResult {
  mfaRequired: boolean
  mfaToken?: string
}

interface AuthContextValue {
  user: User | null
  isLoading: boolean
  isAuthenticated: boolean
  login: (email: string, password: string) => Promise<LoginResult>
  verifyMfa: (mfaToken: string, code: string) => Promise<void>
  logout: () => Promise<void>
  refreshMe: () => Promise<void>
  setUser: (user: User) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(() => getStoredUser())
  const [isLoading, setIsLoading] = useState(true)

  const refreshMe = useCallback(async () => {
    try {
      const me = await api.get<User>('/auth/me', undefined, { skipAuthRedirect: true })
      setUserState(me)
      updateStoredUser(me)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearAuth()
        setUserState(null)
      }
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshMe()
  }, [refreshMe])

  const login = useCallback(async (email: string, password: string): Promise<LoginResult> => {
    clearAuth()
    const session = await api.post<LoginResponse>('/auth/login', { email, password }, { skipAuthRedirect: true })
    if (session.mfaRequired) {
      if (!session.mfaToken) throw new Error('MFA token is missing')
      setUserState(null)
      setIsLoading(false)
      return { mfaRequired: true, mfaToken: session.mfaToken }
    }
    setAuthSession({ user: session.user })
    setUserState(session.user)
    setIsLoading(false)
    return { mfaRequired: false }
  }, [])

  const verifyMfa = useCallback(async (mfaToken: string, code: string) => {
    const session = await api.post<LoginResponse>('/auth/mfa/verify', { mfaToken, code }, { skipAuthRedirect: true })
    setAuthSession({ user: session.user })
    setUserState(session.user)
    setIsLoading(false)
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', undefined, { skipAuthRedirect: true })
    } catch {
      clearAuth()
      setUserState(null)
      return
    }
    clearAuth()
    setUserState(null)
  }, [])

  const setUser = useCallback((next: User) => {
    setUserState(next)
    updateStoredUser(next)
  }, [])

  const value = useMemo(
    () => ({ user, isLoading, isAuthenticated: Boolean(user), login, verifyMfa, logout, refreshMe, setUser }),
    [user, isLoading, login, verifyMfa, logout, refreshMe, setUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
