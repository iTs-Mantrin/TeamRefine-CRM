import type { ReactNode } from 'react'
import { usePermissions } from '@/hooks/usePermissions'

type PermissionList = string | string[]

export interface PermissionGateProps {
  permission?: string
  any?: PermissionList
  all?: PermissionList
  fallback?: ReactNode
  children?: ReactNode
}

function toList(value?: PermissionList): string[] {
  if (!value) return []
  return Array.isArray(value) ? value : [value]
}

export function PermissionGate({ permission, any, all, fallback = null, children }: PermissionGateProps) {
  const { hasPermission, hasAnyPermission, hasAllPermissions } = usePermissions()
  const anyList = toList(any)
  const allList = toList(all)
  const allowed = (!permission || hasPermission(permission))
    && (anyList.length === 0 || hasAnyPermission(...anyList))
    && (allList.length === 0 || hasAllPermissions(...allList))

  return <>{allowed ? children : fallback}</>
}

type WrapperProps = Omit<PermissionGateProps, 'permission' | 'any' | 'all'>

export function hasPermission(props: WrapperProps & { permission: string }) {
  return <PermissionGate {...props} />
}

export function hasAnyPermission(props: WrapperProps & { any: PermissionList }) {
  return <PermissionGate {...props} />
}

export function hasAllPermissions(props: WrapperProps & { all: PermissionList }) {
  return <PermissionGate {...props} />
}
