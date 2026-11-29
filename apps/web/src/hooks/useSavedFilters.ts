import { useEffect, useState } from 'react'

export interface SavedFilterView<T extends Record<string, unknown>> {
  name: string
  filters: T
}

export interface SavedFiltersState<T extends Record<string, unknown>> {
  filters: T
  saved: SavedFilterView<T>[]
}

export interface UseSavedFiltersResult<T extends Record<string, unknown>> {
  filters: T
  setFilter: <K extends keyof T>(name: K, value: T[K]) => void
  setFilters: (updates: Partial<T> | ((current: T) => T)) => void
  reset: () => void
  saved: SavedFilterView<T>[]
  saveCurrent: (name: string, filters?: T) => void
  removeSaved: (name: string) => void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function readState<T extends Record<string, unknown>>(storageKey: string, defaults: T): SavedFiltersState<T> {
  const fallback: SavedFiltersState<T> = { filters: { ...defaults }, saved: [] }
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return fallback
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return fallback
    const storedFilters = isRecord(parsed.filters) ? (parsed.filters as Partial<T>) : {}
    const saved = Array.isArray(parsed.saved)
      ? parsed.saved
          .filter((view): view is SavedFilterView<T> =>
            isRecord(view) && typeof view.name === 'string' && isRecord(view.filters))
          .map((view) => ({ name: view.name, filters: view.filters as T }))
      : []
    return { filters: { ...defaults, ...storedFilters }, saved }
  } catch {
    return fallback
  }
}

function writeState<T extends Record<string, unknown>>(storageKey: string, state: SavedFiltersState<T>): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state))
  } catch {
    return
  }
}

export function useSavedFilters<T extends Record<string, unknown>>(key: string, defaults: T): UseSavedFiltersResult<T> {
  const storageKey = `tr_saved_filters_${key}`
  const [state, setState] = useState<SavedFiltersState<T>>(() => readState(storageKey, defaults))

  useEffect(() => {
    writeState(storageKey, state)
  }, [storageKey, state])

  const setFilter = <K extends keyof T>(name: K, value: T[K]) => {
    setState((current) => ({ ...current, filters: { ...current.filters, [name]: value } }))
  }

  const setFilters = (updates: Partial<T> | ((current: T) => T)) => {
    setState((current) => ({
      ...current,
      filters: typeof updates === 'function'
        ? (updates as (value: T) => T)(current.filters)
        : { ...current.filters, ...updates },
    }))
  }

  const reset = () => {
    setState((current) => ({ ...current, filters: { ...defaults } }))
  }

  const saveCurrent = (name: string, viewFilters?: T) => {
    const trimmed = name.trim()
    if (!trimmed) return
    setState((current) => ({
      ...current,
      saved: [
        ...current.saved.filter((view) => view.name !== trimmed),
        { name: trimmed, filters: { ...(viewFilters ?? current.filters) } },
      ],
    }))
  }

  const removeSaved = (name: string) => {
    setState((current) => ({ ...current, saved: current.saved.filter((view) => view.name !== name) }))
  }

  return {
    filters: state.filters,
    setFilter,
    setFilters,
    reset,
    saved: state.saved,
    saveCurrent,
    removeSaved,
  }
}
