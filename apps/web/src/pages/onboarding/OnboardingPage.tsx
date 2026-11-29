import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Circle, ExternalLink, Rocket } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { api, getErrorMessage } from '@/lib/api'
import { asArray } from '@/lib/utils'
import type { DataRecord } from '@/types'
import { PageHeader } from '@/components/shared/page-header'
import { StatCard } from '@/components/shared/stat-card'
import { EmptyState, ErrorState } from '@/components/shared/empty-state'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'

const LINKS: { label: string; to: string }[] = [
  { label: 'Workspace settings', to: '/app/workspace' },
  { label: 'Security & MFA', to: '/app/security' },
  { label: 'Integration providers', to: '/app/providers' },
  { label: 'Automation rules', to: '/app/automation' },
  { label: 'Reports', to: '/app/reports' },
  { label: 'Settings', to: '/app/settings' },
]

export function OnboardingPage() {
  const queryClient = useQueryClient()
  const onboarding = useQuery({ queryKey: ['workspace', 'onboarding'], queryFn: () => api.get<DataRecord>('/workspace/onboarding') })

  const complete = useMutation({
    mutationFn: () => api.post('/workspace/onboarding/complete', {}),
    onSuccess: () => { toast.success('Onboarding marked complete'); void queryClient.invalidateQueries({ queryKey: ['workspace'] }) },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const data = onboarding.data ?? {}
  const steps = asArray<DataRecord>(data.steps ?? data.checklist ?? data.items)
  const completed = steps.filter((s) => Boolean(s.completed ?? s.done ?? s.complete)).length
  const total = steps.length || Number(data.total ?? 0)
  const progress = total > 0 ? Math.round((completed / total) * 100) : Number(data.progress ?? 0)
  const isComplete = Boolean(data.completed ?? data.complete) || (total > 0 && completed >= total)

  return (
    <div className="space-y-6">
      <PageHeader title="Onboarding" description="Track workspace setup progress and complete key configuration steps." actions={<Button size="sm" onClick={() => complete.mutate()} disabled={complete.isPending || isComplete}><Rocket className="mr-1.5 h-3.5 w-3.5" />{isComplete ? 'Completed' : complete.isPending ? 'Completing…' : 'Mark complete'}</Button>} />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label="Progress" value={`${progress}%`} icon={<Rocket className="h-4 w-4" />} tone="blue" loading={onboarding.isLoading} />
        <StatCard label="Completed steps" value={completed} icon={<CheckCircle2 className="h-4 w-4" />} tone="emerald" loading={onboarding.isLoading} />
        <StatCard label="Remaining" value={Math.max(0, total - completed)} icon={<Circle className="h-4 w-4" />} tone="amber" loading={onboarding.isLoading} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Checklist</CardTitle><CardDescription>Complete these steps to finish onboarding your workspace.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            {onboarding.isLoading ? <Skeleton className="h-40 w-full" /> : onboarding.isError ? <ErrorState message={getErrorMessage(onboarding.error)} onRetry={() => void onboarding.refetch()} /> : steps.length === 0 ? <EmptyState title="No checklist items" description="Onboarding steps are not available." /> : (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm"><span className="font-medium">Overall progress</span><span className="text-muted-foreground">{completed} / {total}</span></div>
                  <Progress value={progress} />
                </div>
                <div className="space-y-2">
                  {steps.map((step, index) => {
                    const done = Boolean(step.completed ?? step.done ?? step.complete)
                    return (
                      <div key={String(step.id ?? step.key ?? index)} className="flex items-start gap-3 rounded-lg border p-3">
                        <div className={done ? 'text-emerald-600' : 'text-muted-foreground'}>{done ? <CheckCircle2 className="mt-0.5 h-4 w-4" /> : <Circle className="mt-0.5 h-4 w-4" />}</div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{String(step.title ?? step.name ?? step.label ?? `Step ${index + 1}`)}</p>
                          {step.description && <p className="text-xs text-muted-foreground">{String(step.description)}</p>}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Quick links</CardTitle><CardDescription>Jump to relevant setup pages.</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {LINKS.map((link) => (
              <Button key={link.to} asChild variant="outline" className="w-full justify-between">
                <Link to={link.to}><span>{link.label}</span><ExternalLink className="h-3.5 w-3.5" /></Link>
              </Button>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
