import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Activity, BookOpen, KeyRound, Shield, ShieldAlert, ShieldCheck } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import { useAuth } from '@/context/AuthContext'
import { api, getErrorMessage } from '@/lib/api'
import type { DataRecord, User } from '@/types'
import { PageHeader } from '@/components/shared/page-header'
import { StatCard } from '@/components/shared/stat-card'
import { EmptyState, ErrorState } from '@/components/shared/empty-state'
import { StatusBadge } from '@/components/shared/status-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'

function asText(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : JSON.stringify(value)
}

export function SecurityPage() {
  const queryClient = useQueryClient()
  const { user: authUser, setUser } = useAuth()
  const [activationCode, setActivationCode] = useState('')
  const [disableCode, setDisableCode] = useState('')
  const [setupData, setSetupData] = useState<DataRecord | null>(null)

  const me = useQuery({ queryKey: ['auth', 'me'], queryFn: () => api.get<User>('/auth/me') })
  const health = useQuery({
    queryKey: ['health', 'detailed'],
    queryFn: async () => {
      const res = await fetch('/health/detailed', { headers: { Accept: 'application/json' } })
      if (!res.ok) throw new Error(`Health check failed (${res.status})`)
      return res.json() as Promise<DataRecord>
    },
  })

  const setup = useMutation({
    mutationFn: () => api.post<DataRecord>('/auth/mfa/setup', {}),
    onSuccess: (data) => { setSetupData(data); toast.success('MFA setup initiated') },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const activate = useMutation({
    mutationFn: () => api.post('/auth/mfa/activate', { code: activationCode }),
    onSuccess: () => { if (authUser) setUser({ ...authUser, mfaEnabled: true }); toast.success('MFA activated'); setActivationCode(''); setSetupData(null); void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] }) },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const disable = useMutation({
    mutationFn: () => api.post('/auth/mfa/disable', { code: disableCode }),
    onSuccess: () => { if (authUser) setUser({ ...authUser, mfaEnabled: false }); toast.success('MFA disabled'); setDisableCode(''); void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] }) },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const user = me.data
  const mfaEnabled = Boolean(user?.mfaEnabled ?? (user as DataRecord | undefined)?.mfa?.enabled)
  const otpauth = asText(setupData?.otpauthUri ?? setupData?.otpauthUrl ?? setupData?.otpauthURI ?? setupData?.uri)
  const secret = asText(setupData?.secret ?? setupData?.base32)
  const healthData = health.data ?? {}
  const checks: DataRecord[] = Array.isArray(healthData.checks)
    ? (healthData.checks as DataRecord[])
    : Object.entries(healthData.services ?? healthData.dependencies ?? {}).map(([name, value]) => ({ name, status: typeof value === 'object' && value ? (value as DataRecord).status : value })) as DataRecord[]

  return (
    <div className="space-y-6">
      <PageHeader title="Security" description="Manage multi-factor authentication and monitor platform health." />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label="MFA status" value={mfaEnabled ? 'Enabled' : 'Disabled'} icon={mfaEnabled ? <ShieldCheck className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />} tone={mfaEnabled ? 'emerald' : 'amber'} loading={me.isLoading} />
        <StatCard label="Current user" value={user?.name ?? '—'} icon={<Shield className="h-4 w-4" />} tone="blue" loading={me.isLoading} />
        <StatCard label="Health" value={String(healthData.status ?? (health.isError ? 'Unavailable' : '—'))} icon={<Activity className="h-4 w-4" />} tone={String(healthData.status).toLowerCase().includes('ok') ? 'emerald' : 'slate'} loading={health.isLoading} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><KeyRound className="h-4 w-4" /> Multi-factor authentication</CardTitle><CardDescription>Set up or disable MFA for your authenticated account.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            {me.isError ? <ErrorState message={getErrorMessage(me.error)} onRetry={() => void me.refetch()} /> : me.isLoading ? <Skeleton className="h-40 w-full" /> : (
              <>
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <p className="text-sm font-medium">Account MFA</p>
                    <p className="text-xs text-muted-foreground">{user?.email ?? 'Authenticated user'}</p>
                  </div>
                  <StatusBadge value={mfaEnabled ? 'Enabled' : 'Disabled'} />
                </div>

                {!mfaEnabled && (
                  <div className="space-y-3 rounded-lg border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">Set up MFA</p>
                      <Button size="sm" variant="outline" onClick={() => setup.mutate()} disabled={setup.isPending}>{setup.isPending ? 'Generating…' : 'Generate setup'}</Button>
                    </div>
                     {setupData && (
                       <div className="space-y-2">
                         {otpauth && (
                           <div className="flex flex-col items-center gap-2 rounded-lg border bg-white p-3">
                             <QRCodeSVG value={otpauth} size={168} marginSize={2} level="M" title="MFA setup QR code" />
                             <p className="text-center text-xs text-muted-foreground">Scan with your authenticator app</p>
                           </div>
                         )}
                         {secret && <div><Label>Secret</Label><div className="mt-1 rounded-md border bg-muted/40 p-2 font-mono text-xs break-all">{secret}</div></div>}
                        {otpauth && <div><Label>OTPAuth URI</Label><div className="mt-1 rounded-md border bg-muted/40 p-2 font-mono text-xs break-all">{otpauth}</div></div>}
                        <div className="space-y-1.5">
                          <Label htmlFor="activate-code">Activation code</Label>
                          <div className="flex gap-2">
                            <Input id="activate-code" value={activationCode} onChange={(e) => setActivationCode(e.target.value)} placeholder="6-digit code" />
                            <Button onClick={() => activate.mutate()} disabled={!activationCode.trim() || activate.isPending}>{activate.isPending ? 'Activating…' : 'Activate'}</Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {mfaEnabled && (
                  <div className="space-y-2 rounded-lg border p-3">
                    <p className="text-sm font-medium">Disable MFA</p>
                    <p className="text-xs text-muted-foreground">Enter a valid authenticator code to disable MFA.</p>
                    <div className="flex gap-2">
                      <Input value={disableCode} onChange={(e) => setDisableCode(e.target.value)} placeholder="6-digit code" />
                      <Button variant="destructive" onClick={() => disable.mutate()} disabled={!disableCode.trim() || disable.isPending}>{disable.isPending ? 'Disabling…' : 'Disable'}</Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Activity className="h-4 w-4" /> Health monitoring</CardTitle><CardDescription>Live system status from /health/detailed.</CardDescription></CardHeader>
          <CardContent>
            {health.isLoading ? <Skeleton className="h-40 w-full" /> : health.isError ? <ErrorState message={(health.error as Error).message} onRetry={() => void health.refetch()} /> : (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <span className="text-sm font-medium">Overall status</span>
                  <Badge variant={String(healthData.status).toLowerCase().includes('ok') ? 'default' : 'secondary'} className={String(healthData.status).toLowerCase().includes('ok') ? 'bg-emerald-600' : ''}>{String(healthData.status ?? 'Unknown')}</Badge>
                </div>
                {checks.length ? (
                  <div className="space-y-2">
                    {checks.map((check, index) => (
                      <div key={String(check.name ?? index)} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                        <span>{String(check.name ?? check.service ?? `Check ${index + 1}`)}</span>
                        <StatusBadge value={String(check.status ?? check.state ?? 'Unknown')} />
                      </div>
                    ))}
                  </div>
                ) : <EmptyState title="No component checks" description="Detailed component checks are not available." />}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><BookOpen className="h-4 w-4" /> Documentation</CardTitle><CardDescription>Operational references for security and incident handling.</CardDescription></CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm"><a href="/docs/RUNBOOK.md" target="_blank" rel="noreferrer">RUNBOOK.md</a></Button>
          <Button asChild variant="outline" size="sm"><a href="/docs" target="_blank" rel="noreferrer">Docs index</a></Button>
        </CardContent>
      </Card>
    </div>
  )
}
