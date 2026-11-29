import { useMemo } from 'react'
import {
  hasAllPermissions as sharedHasAllPermissions,
  hasAnyPermission as sharedHasAnyPermission,
  hasPermission as sharedHasPermission,
  isFullAccessRole,
} from '@teamrefine/shared'
import { useAuth } from '@/context/AuthContext'

export function usePermissions() {
  const { user } = useAuth()
  const granted = useMemo(() => user?.permissions ?? [], [user?.permissions])
  const permissions = useMemo(() => new Set(granted), [granted])
  const dataScopes = useMemo(() => (user?.dataScopes ?? {}) as Record<string, string>, [user?.dataScopes])
  const role = user?.role ?? ''
  const isSuperAdmin = role === 'Super Admin'
  const isFullAccess = isFullAccessRole(role) || granted.includes('*')
  const isAdmin = isFullAccess

  const hasPermission = (permission: string) => sharedHasPermission(role, granted, permission)
  const hasAnyPermission = (...items: string[]) => sharedHasAnyPermission(role, granted, ...items)
  const hasAllPermissions = (...items: string[]) => sharedHasAllPermissions(role, granted, ...items)

  const can = hasPermission
  const canAny = hasAnyPermission
  const canAll = hasAllPermissions

  return {
    can,
    canAny,
    canAll,
    isAdmin,
    isSuperAdmin,
    permissions,
    role,
    hasPermission,
    hasAnyPermission,
    hasAllPermissions,
    isFullAccess,
    dataScopes,
  }
}
