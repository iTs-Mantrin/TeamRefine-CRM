import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, CreditCard, Gauge, Save, SlidersHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { api, getErrorMessage } from '@/lib/api'
import { asArray, displayName, formatNumber } from '@/lib/utils'
import { usePermissions } from '@/hooks/usePermissions'
import type { DataRecord } from '@/types'
import { PageHeader } from '@/components/shared/page-header'
import { StatCard } from '@/components/shared/stat-card'
import { EmptyState, ErrorState } from '@/components/shared/empty-state'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { Progress } from '@/components/ui/progress'

const WORKSPACE_PLANS = ['Free', 'Starter', 'Growth', 'Scale']

export function WorkspacePage() {
  const queryClient = useQueryClient()
  const { role } = usePermissions()
  const [form, setForm] = useState<DataRecord>({})
  const [plan, setPlan] = useState('')
  const [transferTarget, setTransferTarget] = useState('')
  const [confirmTransfer, setConfirmTransfer] = useState(false)

  const workspace = useQuery({ queryKey: ['workspace'], queryFn: () => api.get<DataRecord>('/workspace') })
  const usage = useQuery({ queryKey: ['workspace', 'usage'], queryFn: () => api.get<DataRecord>('/workspace/usage') })
  const billing = useQuery({ queryKey: ['workspace', 'billing'], queryFn: () => api.get<DataRecord>('/workspace/billing') })
  const members = useQuery({
    queryKey: ['team', 'transfer-candidates'],
    queryFn: () => api.get<DataRecord>('/team?limit=100'),
    enabled: role === 'Owner',
  })

  useEffect(() => {
    if (workspace.data) {
      const data = workspace.data as DataRecord
      setForm({
        name: String((data.workspace as DataRecord | undefined)?.name ?? ''),
        locale: String((data.workspace as DataRecord | undefined)?.locale ?? ''),
        onboardingComplete: Boolean((data.workspace as DataRecord | undefined)?.onboardingComplete),
        featureFlags: (data.featureFlags ?? {}) as Record<string, boolean>,
        limits: (data.limits ?? {}) as Record<string, number>,
      })
      setPlan(String((data.workspace as DataRecord | undefined)?.plan ?? ''))
    }
  }, [workspace.data])

  useEffect(() => {
    if (billing.data?.plan) setPlan(String(billing.data.plan))
  }, [billing.data])

  const save = useMutation({
    mutationFn: () => api.put('/workspace', form),
    onSuccess: () => { toast.success('Workspace updated'); void queryClient.invalidateQueries({ queryKey: ['workspace'] }) },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const changePlan = useMutation({
    mutationFn: (next: string) => api.post('/workspace/billing/plan', { plan: next }),
    onSuccess: () => { toast.success('Billing plan updated'); void queryClient.invalidateQueries({ queryKey: ['workspace'] }); void billing.refetch() },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const transferOwnership = useMutation({
    mutationFn: (userId: string) => api.post('/workspace/transfer-ownership', { userId }),
    onSuccess: () => {
      toast.success('Workspace ownership transferred')
      setTransferTarget('')
      setConfirmTransfer(false)
      void queryClient.invalidateQueries({ queryKey: ['team'] })
      void queryClient.invalidateQueries({ queryKey: ['workspace'] })
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const setValue = (key: string, value: unknown) => setForm((current) => ({ ...current, [key]: value }))
  const setNested = (group: string, key: string, value: unknown) => setForm((current) => ({ ...current, [group]: { ...(current[group] ?? {}), [key]: value } }))

  const limits = (form.limits ?? {}) as Record<string, unknown>
  const flags = (form.featureFlags ?? form.features ?? {}) as Record<string, unknown>
  const usageRows = useMemo(() => {
    const usageData = usage.data ?? {}
    const entries = Object.entries((usageData.metrics ?? usageData.usage ?? usageData) as Record<string, unknown>)
    return entries.filter(([, value]) => typeof value === 'number' || (value && typeof value === 'object'))
  }, [usage.data])
  const ownerCandidates = useMemo(
    () => asArray<DataRecord>(members.data?.data ?? members.data).filter((member) => member.role !== 'Owner' && member.isActive !== false),
    [members.data],
  )

  return (
    <div className="space-y-6">
      <PageHeader title="Workspace" description="Manage workspace profile, plans, limits and feature flags." actions={<Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}><Save className="mr-1.5 h-4 w-4" />{save.isPending ? 'Saving…' : 'Save workspace'}</Button>} />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label="Plan" value={plan || String(form.plan ?? '—')} icon={<CreditCard className="h-4 w-4" />} tone="blue" loading={workspace.isLoading} />
        <StatCard label="Feature flags" value={Object.keys(flags).length} icon={<SlidersHorizontal className="h-4 w-4" />} tone="violet" loading={workspace.isLoading} />
        <StatCard label="Usage metrics" value={usageRows.length} icon={<Gauge className="h-4 w-4" />} tone="emerald" loading={usage.isLoading} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Building2 className="h-4 w-4" /> Workspace profile</CardTitle><CardDescription>Core settings for your workspace.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {workspace.isLoading ? <Skeleton className="h-48 w-full" /> : workspace.isError ? <ErrorState message={getErrorMessage(workspace.error)} onRetry={() => void workspace.refetch()} /> : (
              <>
                <div className="space-y-1.5"><Label htmlFor="ws-name">Name</Label><Input id="ws-name" value={String(form.name ?? '')} onChange={(e) => setValue('name', e.target.value)} /></div>
                <div className="space-y-1.5"><Label htmlFor="ws-locale">Locale</Label><Input id="ws-locale" value={String(form.locale ?? '')} onChange={(e) => setValue('locale', e.target.value)} placeholder="en-IN" /></div>
                <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                  <div><Label>Onboarding completed</Label><p className="text-xs text-muted-foreground">Mark workspace onboarding as complete.</p></div>
                  <Switch checked={Boolean(form.onboardingComplete)} onCheckedChange={(value) => setValue('onboardingComplete', value)} />
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><CreditCard className="h-4 w-4" /> Billing plan</CardTitle><CardDescription>Select and apply a workspace plan.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {billing.isLoading ? <Skeleton className="h-32 w-full" /> : billing.isError ? <ErrorState message={getErrorMessage(billing.error)} onRetry={() => void billing.refetch()} /> : (
              <>
                <div className="space-y-1.5">
                  <Label>Plan</Label>
                  <Select value={plan || undefined} onValueChange={setPlan}>
                    <SelectTrigger><SelectValue placeholder="Select plan" /></SelectTrigger>
                    <SelectContent>{WORKSPACE_PLANS.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                {billing.data?.status && <p className="text-xs text-muted-foreground">Billing status: {String(billing.data.status)}</p>}
                <Button size="sm" onClick={() => plan && changePlan.mutate(plan)} disabled={!plan || changePlan.isPending}>{changePlan.isPending ? 'Applying…' : 'Apply plan'}</Button>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Feature flags</CardTitle><CardDescription>Enable or disable workspace features.</CardDescription></CardHeader>
          <CardContent className="space-y-1">
            {Object.keys(flags).length === 0 ? <p className="text-xs text-muted-foreground">No feature flags available.</p> : Object.keys(flags).map((key) => (
              <div key={key} className="flex items-center justify-between rounded-lg px-2 py-2 hover:bg-muted/50">
                <Label className="capitalize">{key.replace(/([A-Z])/g, ' $1')}</Label>
                <Switch checked={Boolean((form.featureFlags ?? form.features)?.[key])} onCheckedChange={(value) => setNested(form.featureFlags !== undefined ? 'featureFlags' : 'features', key, value)} />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Limits</CardTitle><CardDescription>Configure workspace resource limits.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {Object.keys(limits).length === 0 ? <p className="text-xs text-muted-foreground">No limits available.</p> : Object.keys(limits).map((key) => (
              <div key={key} className="space-y-1.5">
                <Label className="capitalize">{key.replace(/([A-Z])/g, ' $1')}</Label>
                <Input type="number" value={String(form.limits?.[key] ?? '')} onChange={(e) => setNested('limits', key, e.target.value === '' ? '' : Number(e.target.value))} />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Usage</CardTitle><CardDescription>Current resource consumption against workspace allowances.</CardDescription></CardHeader>
          <CardContent>
            {usage.isLoading ? <Skeleton className="h-32 w-full" /> : usage.isError ? <ErrorState message={getErrorMessage(usage.error)} onRetry={() => void usage.refetch()} /> : usageRows.length === 0 ? <EmptyState title="No usage data" description="Usage metrics are not available." /> : (
              <div className="grid gap-4 sm:grid-cols-2">
                {usageRows.map(([key, value]) => {
                  const used = typeof value === 'number' ? value : Number((value as DataRecord).used ?? (value as DataRecord).current ?? 0)
                  const limit = typeof value === 'object' && value ? Number((value as DataRecord).limit ?? (value as DataRecord).max ?? 0) : 0
                  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
                  return (
                    <div key={key} className="space-y-2 rounded-lg border p-3">
                      <div className="flex items-center justify-between text-sm"><span className="font-medium capitalize">{key.replace(/([A-Z])/g, ' $1')}</span><span className="text-xs text-muted-foreground">{formatNumber(used)}{limit ? ` / ${formatNumber(limit)}` : ''}</span></div>
                      {limit > 0 && <Progress value={pct} />}
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {role === 'Owner' && (
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle>Ownership transfer</CardTitle><CardDescription>Transfer workspace ownership to another active member. You will become an Admin.</CardDescription></CardHeader>
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="transfer-owner">New owner</Label>
                <Select value={transferTarget || undefined} onValueChange={setTransferTarget}>
                  <SelectTrigger id="transfer-owner"><SelectValue placeholder="Select an active member" /></SelectTrigger>
                  <SelectContent>
                    {ownerCandidates.map((member) => (
                      <SelectItem key={String(member.id)} value={String(member.id)}>{displayName(member)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button variant="destructive" size="sm" disabled={!transferTarget || transferOwnership.isPending} onClick={() => setConfirmTransfer(true)}>
                {transferOwnership.isPending ? 'Transferring…' : 'Transfer ownership'}
              </Button>
            </CardContent>
          </Card>
        )}
      </div>

      <ConfirmationDialog
        open={confirmTransfer}
        onOpenChange={setConfirmTransfer}
        title="Transfer workspace ownership?"
        description="The selected member becomes the workspace Owner and your role changes to Admin. This action is recorded in the audit log."
        destructive
        confirmLabel="Transfer ownership"
        loading={transferOwnership.isPending}
        onConfirm={async () => {
          if (!transferTarget) return
          try {
            await transferOwnership.mutateAsync(transferTarget)
          } catch {
            setConfirmTransfer(false)
          }
        }}
      />
    </div>
  )
}
