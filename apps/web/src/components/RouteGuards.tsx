import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { PermissionGate } from '@/components/PermissionGate'
import { AccessDeniedPage } from '@/pages/errors/AccessDeniedPage'

export function ProtectedRoute() {
  const { isLoading, isAuthenticated } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    )
  }
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: location.pathname }} replace />
  return <Outlet />
}

export function PublicOnlyRoute() {
  const { isLoading, isAuthenticated } = useAuth()
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    )
  }
  if (isAuthenticated) return <Navigate to="/app" replace />
  return <Outlet />
}

export function PermissionRoute({
  permission,
  any,
  all,
  children,
}: {
  permission?: string
  any?: string | string[]
  all?: string | string[]
  children?: ReactNode
}) {
  const location = useLocation()

  return (
    <PermissionGate
      permission={permission}
      any={any}
      all={all}
      fallback={<AccessDeniedPage attemptedPath={location.pathname} />}
    >
      {children ?? <Outlet />}
    </PermissionGate>
  )
}
