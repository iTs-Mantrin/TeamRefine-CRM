import type { ApiEnvelope, QueryParams, User } from '@/types'

export const USER_KEY = 'tr_user'
export const THEME_KEY = 'tr_theme'

function removeLegacyTokens(): void {
  try {
    window.localStorage.removeItem('tr_access_token')
    window.localStorage.removeItem('tr_refresh_token')
  } catch {
    return
  }
}

if (typeof window !== 'undefined') removeLegacyTokens()

export class ApiError extends Error {
  code: string
  status: number
  details?: unknown

  constructor(message: string, code = 'UNKNOWN_ERROR', status = 0, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = details
  }
}

export interface RequestOptions {
  params?: QueryParams | Record<string, any>
  headers?: Record<string, string>
  portalToken?: string
  skipAuthRedirect?: boolean
  signal?: AbortSignal
}

export interface UploadOptions extends RequestOptions {
  method?: 'POST' | 'PUT' | 'PATCH'
}

const rawBase = (import.meta.env.VITE_API_URL as string | undefined) || '/api'
const BASE_URL = rawBase.replace(/\/$/, '')

export function assetUrl(value?: string | null): string | undefined {
  if (!value) return undefined
  if (/^(https?:\/\/|data:|blob:|\/)/i.test(value)) return value
  return `${BASE_URL}/documents/file?path=${encodeURIComponent(value)}`
}

function buildUrl(path: string, params?: RequestOptions['params']): string {
  const url = `${BASE_URL}${path.startsWith('/') ? path : `/${path}`}`
  if (!params) return url
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return
    if (Array.isArray(value)) {
      if (value.length) search.set(key, value.join(','))
    } else if (value instanceof Date) {
      search.set(key, value.toISOString())
    } else {
      search.set(key, String(value))
    }
  })
  const query = search.toString()
  return query ? `${url}?${query}` : url
}

function buildHeaders(options: RequestOptions, body?: unknown): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json', ...(options.headers ?? {}) }
  if (options.portalToken) headers['x-portal-token'] = options.portalToken
  if (body !== undefined && !(body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }
  return headers
}

function handleUnauthorized(options: RequestOptions): void {
  if (options.skipAuthRedirect || options.portalToken) return
  clearAuth()
  if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
    window.location.assign('/login')
  }
}

async function parseError(response: Response): Promise<ApiError> {
  try {
    const payload = (await response.json()) as ApiEnvelope<unknown>
    if (payload?.error) {
      return new ApiError(payload.error.message || 'Request failed', payload.error.code, response.status, payload.error.details)
    }
    if (payload?.message) return new ApiError(payload.message, 'REQUEST_FAILED', response.status)
  } catch {
    return new ApiError(`Request failed (${response.status})`, 'REQUEST_FAILED', response.status)
  }
  return new ApiError(`Request failed (${response.status})`, 'REQUEST_FAILED', response.status)
}

const RESPONSE_ALIASES: Record<string, string> = {
  fullName: 'name',
  budgetRange: 'budget',
  transactionRef: 'reference',
  allowedSections: 'sections',
  expectedDeadline: 'dueDate',
  assignedTeam: 'team',
  expiryDate: 'validUntil',
  tax: 'taxRate',
  terms: 'notes',
  unitPrice: 'rate',
  date: 'paidDate',
  project: 'projectId',
  lead: 'leadId',
}

function normalizeIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeIds)
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    const result: Record<string, unknown> = { ...record }
    if ('_id' in result && !('id' in result)) result.id = result._id
    for (const [from, to] of Object.entries(RESPONSE_ALIASES)) {
      if (from in result && !(to in result)) result[to] = result[from]
    }
    if ('fullName' in result && 'description' in result && !('requirements' in result)) {
      result.requirements = result.description
    }
    if ('assignedTo' in result && !('assigneeId' in result)) result.assigneeId = result.assignedTo
    if ('client' in result && !('clientId' in result)) result.clientId = result.client
    if ('manager' in result && !('managerId' in result)) result.managerId = result.manager
    if ('quotation' in result && !('quotationId' in result)) result.quotationId = result.quotation
    for (const key of Object.keys(result)) {
      if (key !== '_id') result[key] = normalizeIds(result[key])
    }
    return result
  }
  return value
}

async function unwrap<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T
  const payload = (await response.json()) as ApiEnvelope<T> | T
  if (payload && typeof payload === 'object' && 'success' in payload && payload.success === false) {
    const error = (payload as ApiEnvelope<T>).error
    throw new ApiError(error?.message ?? 'Request failed', error?.code ?? 'REQUEST_FAILED', response.status, error?.details)
  }
  const data = payload && typeof payload === 'object' && 'data' in payload && 'success' in payload
    ? (payload as ApiEnvelope<T>).data
    : payload
  return normalizeIds(data) as T
}

async function request<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const response = await fetch(buildUrl(path, options.params), {
    method,
    credentials: 'include',
    headers: buildHeaders(options, body),
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    signal: options.signal,
  })
  if (!response.ok) {
    if (response.status === 401) handleUnauthorized(options)
    throw await parseError(response)
  }
  return unwrap<T>(response)
}

export const api = {
  get: <T>(path: string, params?: RequestOptions['params'], options?: RequestOptions) =>
    request<T>('GET', path, undefined, { ...options, params: params ?? options?.params }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('POST', path, body, options),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('PUT', path, body, options),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('PATCH', path, body, options),
  delete: <T>(path: string, options?: RequestOptions) => request<T>('DELETE', path, undefined, options),
  upload: <T>(path: string, formData: FormData, options: UploadOptions = {}) =>
    request<T>(options.method ?? 'POST', path, formData, options),
  getBlob: async (path: string, params?: RequestOptions['params'], options: RequestOptions = {}): Promise<Blob> => {
    const response = await fetch(buildUrl(path, params), {
      method: 'GET',
      credentials: 'include',
      headers: buildHeaders({ ...options, headers: { ...options.headers, Accept: '*/*' } }),
      signal: options.signal,
    })
    if (!response.ok) {
      if (response.status === 401) handleUnauthorized(options)
      throw await parseError(response)
    }
    return response.blob()
  },
}

export const portalApi = {
  get: <T>(token: string, path: string, params?: RequestOptions['params'], options?: RequestOptions) =>
    request<T>('GET', path, undefined, { ...options, params: params ?? options?.params, portalToken: token }),
  post: <T>(token: string, path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('POST', path, body, { ...options, portalToken: token }),
  getBlob: (token: string, path: string, params?: RequestOptions['params']) =>
    api.getBlob(path, params, { portalToken: token }),
}

export function getStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY)
    return raw ? (JSON.parse(raw) as User) : null
  } catch {
    return null
  }
}

export function setAuthSession(session: { user: User }): void {
  localStorage.setItem(USER_KEY, JSON.stringify(session.user))
}

export function updateStoredUser(user: User): void {
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

export function clearAuth(): void {
  localStorage.removeItem('tr_access_token')
  localStorage.removeItem('tr_refresh_token')
  localStorage.removeItem(USER_KEY)
}

function formatErrorDetails(details: unknown): string {
  if (!details) return ''
  if (typeof details === 'string') return details
  if (Array.isArray(details)) return details.map(formatErrorDetails).filter(Boolean).join('; ')
  if (typeof details === 'object') {
    return Object.entries(details as Record<string, unknown>)
      .map(([key, value]) => {
        const formatted = formatErrorDetails(value)
        return formatted ? (key === 'fieldErrors' ? formatted : `${key}: ${formatted}`) : ''
      })
      .filter(Boolean)
      .join('; ')
  }
  return String(details)
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const details = formatErrorDetails(error.details)
    return details ? `${error.message}: ${details}` : error.message
  }
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}
