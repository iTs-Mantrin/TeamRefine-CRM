import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, ShieldAlert } from 'lucide-react'
import { PageHeader } from '@/components/shared/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

export function AccessDeniedPage({ attemptedPath }: { attemptedPath?: string }) {
  const location = useLocation()
  const path = attemptedPath ?? location.pathname

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-2xl flex-col justify-center gap-5">
      <PageHeader
        title="Access denied"
        description="Your account does not have permission to open this part of the workspace."
      />
      <Card className="border-amber-200/70 dark:border-amber-500/20">
        <CardContent className="flex flex-col items-center gap-4 px-6 py-10 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-semibold tracking-tight">You do not have access to this page</h2>
            <p className="mx-auto max-w-md text-sm text-muted-foreground">
              This area is restricted to team members with the required role permissions. If you believe this is a mistake, ask a workspace administrator to update your access.
            </p>
          </div>
          {path && (
            <Badge variant="outline" className="max-w-full font-mono text-[11px] font-normal">
              <span className="truncate">{path}</span>
            </Badge>
          )}
          <Button asChild className="mt-2">
            <Link to="/app">
              <ArrowLeft className="h-4 w-4" /> Return to dashboard
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
