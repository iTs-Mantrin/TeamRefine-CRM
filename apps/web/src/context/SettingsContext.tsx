import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useTheme } from '@/context/ThemeContext'
import type { Settings } from '@/types'

export const DEFAULT_SETTINGS: Settings = {
  companyName: 'TeamRefine Solutions',
  notificationEmail: 'manishkumar.sgtu2025@gmail.com',
  email: '',
  phone: '',
  whatsapp: '',
  website: '',
  address: '',
  googleSpreadsheetId: '',
  currency: 'INR',
  currencySymbol: '₹',
  timezone: 'Asia/Kolkata',
  idPrefixes: {},
  notificationSettings: {},
  portalSettings: {},
  theme: { mode: 'system', accent: '#2563eb' },
}

interface SettingsContextValue {
  settings: Settings
  isLoading: boolean
  refetch: () => void
}

const SettingsContext = createContext<SettingsContextValue | null>(null)

function hexToHsl(value: string): { triplet: string; light: boolean } | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)
  if (!match) return null
  const raw = match[1].length === 3 ? match[1].split('').map((char) => char + char).join('') : match[1]
  const r = parseInt(raw.slice(0, 2), 16) / 255
  const g = parseInt(raw.slice(2, 4), 16) / 255
  const b = parseInt(raw.slice(4, 6), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (delta > 0) {
    s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min)
    if (max === r) h = ((g - b) / delta + (g < b ? 6 : 0)) / 6
    else if (max === g) h = ((b - r) / delta + 2) / 6
    else h = ((r - g) / delta + 4) / 6
  }
  return { triplet: `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`, light: l > 0.6 }
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get<Settings>('/settings'),
    staleTime: 5 * 60 * 1000,
  })
  const { setTheme } = useTheme()

  useEffect(() => {
    const mode = data?.theme?.mode
    if (mode === 'light' || mode === 'dark' || mode === 'system') setTheme(mode)
  }, [data?.theme?.mode, setTheme])

  useEffect(() => {
    const accent = data?.theme?.accent
    if (!accent) return
    const hsl = hexToHsl(accent)
    if (!hsl) return
    const root = document.documentElement
    root.style.setProperty('--primary', hsl.triplet)
    root.style.setProperty('--ring', hsl.triplet)
    root.style.setProperty('--primary-foreground', hsl.light ? '222 47% 11%' : '0 0% 100%')
  }, [data?.theme?.accent])

  const value = useMemo(
    () => ({ settings: data ?? DEFAULT_SETTINGS, isLoading, refetch: () => void refetch() }),
    [data, isLoading, refetch],
  )

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings() {
  const context = useContext(SettingsContext)
  if (!context) throw new Error('useSettings must be used within SettingsProvider')
  return context
}
