import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Clock3, Copy, KeyRound, Mail, Plus, RefreshCw, Send, Sheet, Trash2, TriangleAlert, Webhook } from 'lucide-react'
import { toast } from 'sonner'
import { api, getErrorMessage } from '@/lib/api'
import { formatDateTime } from '@/lib/utils'
import { PERMISSIONS, type IntegrationStatus, type Paginated } from '@/types'
import { PageHeader } from '@/components/shared/page-header'
import { EmptyState, ErrorState } from '@/components/shared/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

type HubStatus = { apiKeys: number; activeEndpoints: number; failedDeliveriesLast24Hours: number; events: string[] }
type ApiKey = { id: string; name: string; keyPrefix: string; permissions: string[]; lastUsedAt?: string; expiresAt?: string; revokedAt?: string; createdAt?: string }
type WebhookEndpoint = { id: string; name: string; url: string; events: string[]; isActive: boolean; lastDeliveryAt?: string; lastStatus?: string; failureCount: number; createdAt?: string }
type Delivery = { id?: string; direction: string; event: string; status: string; responseStatus?: number; error?: string; durationMs?: number; createdAt?: string; endpoint?: { name?: string; url?: string } }
type OneTimeCredential = { label: string; value: string; description: string }
type WebhookSaveResult = { webhook: WebhookEndpoint; signingSecret?: string }

const blankWebhook = { name: '', url: '', events: ['*'], isActive: true }

function copyValue(value: string, label: string) {
  void navigator.clipboard.writeText(value).then(() => toast.success(`${label} copied`)).catch(() => toast.error(`Unable to copy ${label.toLowerCase()}`))
}

function deliveryBadge(status?: string) {
  if (status === 'success') return <Badge className="bg-emerald-600">Success</Badge>
  if (status === 'failed') return <Badge variant="destructive">Failed</Badge>
  return <Badge variant="secondary">{status || 'Pending'}</Badge>
}

export function IntegrationsPage() {
  const [keyDialogOpen, setKeyDialogOpen] = useState(false)
  const [webhookDialogOpen, setWebhookDialogOpen] = useState(false)
  const [credential, setCredential] = useState<OneTimeCredential | null>(null)
  const [keyName, setKeyName] = useState('')
  const [keyPermissions, setKeyPermissions] = useState<string[]>(['integrations.write'])
  const [webhook, setWebhook] = useState(blankWebhook)
  const [editingWebhook, setEditingWebhook] = useState<WebhookEndpoint | null>(null)

  const google = useQuery({ queryKey: ['integrations', 'google'], queryFn: () => api.get<IntegrationStatus>('/integrations/google/status') })
  const email = useQuery({ queryKey: ['integrations', 'email'], queryFn: () => api.get<IntegrationStatus>('/integrations/email/status'), retry: false })
  const hub = useQuery({ queryKey: ['integrations', 'hub-status'], queryFn: () => api.get<HubStatus>('/integrations/hub/status') })
  const events = useQuery({ queryKey: ['integrations', 'hub-events'], queryFn: () => api.get<string[]>('/integrations/hub/events') })
  const keys = useQuery({ queryKey: ['integrations', 'api-keys'], queryFn: () => api.get<ApiKey[]>('/integrations/hub/api-keys') })
  const webhooks = useQuery({ queryKey: ['integrations', 'webhooks'], queryFn: () => api.get<WebhookEndpoint[]>('/integrations/hub/webhooks') })
  const deliveries = useQuery({
    queryKey: ['integrations', 'deliveries'],
    queryFn: () => api.get<Paginated<Delivery>>('/integrations/hub/deliveries', { limit: 12 }),
  })

  const refetchHub = () => {
    void hub.refetch(); void keys.refetch(); void webhooks.refetch(); void deliveries.refetch()
  }

  const sync = useMutation({
    mutationFn: () => api.post('/integrations/google/sync', {}),
    onSuccess: () => { toast.success('Google Sheets sync completed'); void google.refetch() },
    onError: (error) => toast.error(getErrorMessage(error)),
  })
  const resync = useMutation({
    mutationFn: () => api.post('/integrations/google/resync', {}),
    onSuccess: () => { toast.success('Full Google Sheets resync completed'); void google.refetch() },
    onError: (error) => toast.error(getErrorMessage(error)),
  })
  const createKey = useMutation({
    mutationFn: () => api.post<{ apiKey: ApiKey; rawKey: string }>('/integrations/hub/api-keys', { name: keyName, permissions: keyPermissions }),
    onSuccess: (result) => {
      setKeyDialogOpen(false); setKeyName(''); setKeyPermissions(['integrations.write'])
      setCredential({ label: 'API key', value: result.rawKey, description: 'Copy this key now. It is shown only once and gives your application the selected CRM permissions.' })
      toast.success('API key created'); refetchHub()
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })
  const revokeKey = useMutation({
    mutationFn: (id: string) => api.post(`/integrations/hub/api-keys/${id}/revoke`, {}),
    onSuccess: () => { toast.success('API key revoked'); refetchHub() },
    onError: (error) => toast.error(getErrorMessage(error)),
  })
  const saveWebhook = useMutation({
    mutationFn: async (): Promise<WebhookSaveResult> => editingWebhook
      ? { webhook: await api.put<WebhookEndpoint>(`/integrations/hub/webhooks/${editingWebhook.id}`, webhook) }
      : api.post<WebhookSaveResult>('/integrations/hub/webhooks', webhook),
    onSuccess: (result) => {
      setWebhookDialogOpen(false); setEditingWebhook(null); setWebhook(blankWebhook)
      if (result.signingSecret) setCredential({ label: 'Webhook signing secret', value: result.signingSecret, description: 'Use this secret to verify the HMAC SHA-256 signature sent in X-TeamRefine-Signature. It is shown only once.' })
      toast.success(editingWebhook ? 'Webhook updated' : 'Webhook created'); refetchHub()
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })
  const deleteWebhook = useMutation({
    mutationFn: (id: string) => api.delete(`/integrations/hub/webhooks/${id}`),
    onSuccess: () => { toast.success('Webhook deleted'); refetchHub() },
    onError: (error) => toast.error(getErrorMessage(error)),
  })
  const testWebhook = useMutation({
    mutationFn: (id: string) => api.post(`/integrations/hub/webhooks/${id}/test`, {}),
    onSuccess: () => { toast.success('Test delivery sent'); void webhooks.refetch(); void deliveries.refetch() },
    onError: (error) => toast.error(getErrorMessage(error)),
  })
  const regenerateSecret = useMutation({
    mutationFn: (id: string) => api.post<{ signingSecret: string }>(`/integrations/hub/webhooks/${id}/regenerate-secret`, {}),
    onSuccess: (result) => {
      setCredential({ label: 'New webhook signing secret', value: result.signingSecret, description: 'Replace the previous secret in your application immediately. This new value is shown only once.' })
      toast.success('Signing secret regenerated')
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const status: IntegrationStatus = google.data ?? {}
  const connected = Boolean(status.connected ?? status.configured)
  const allEvents = useMemo(() => events.data ?? hub.data?.events ?? [], [events.data, hub.data?.events])
  const deliveryRows = deliveries.data?.data ?? []
  const openCreateWebhook = () => { setEditingWebhook(null); setWebhook(blankWebhook); setWebhookDialogOpen(true) }
  const openEditWebhook = (item: WebhookEndpoint) => { setEditingWebhook(item); setWebhook({ name: item.name, url: item.url, events: item.events, isActive: item.isActive }); setWebhookDialogOpen(true) }
  const toggleEvent = (event: string, checked: boolean) => setWebhook((current) => ({ ...current, events: checked ? [...new Set([...current.events, event])] : current.events.filter((item) => item !== event) }))

  return (
    <div className="space-y-6">
      <PageHeader title="Integrations" description="Connect Google Sheets and let your own applications securely use the TeamRefine CRM API and webhooks." />

      <div className="grid gap-4 md:grid-cols-3">
        {[
          { label: 'Active API keys', value: hub.data?.apiKeys ?? 0, icon: KeyRound, tone: 'text-blue-600 bg-blue-50 dark:bg-blue-500/10 dark:text-blue-300' },
          { label: 'Active webhooks', value: hub.data?.activeEndpoints ?? 0, icon: Webhook, tone: 'text-violet-600 bg-violet-50 dark:bg-violet-500/10 dark:text-violet-300' },
          { label: 'Failed deliveries (24h)', value: hub.data?.failedDeliveriesLast24Hours ?? 0, icon: TriangleAlert, tone: 'text-amber-600 bg-amber-50 dark:bg-amber-500/10 dark:text-amber-300' },
        ].map(({ label, value, icon: Icon, tone }) => <Card key={label}><CardContent className="flex items-center gap-3 p-5"><div className={`rounded-xl p-2.5 ${tone}`}><Icon className="h-5 w-5" /></div><div><p className="text-2xl font-semibold">{hub.isLoading ? '—' : value}</p><p className="text-xs text-muted-foreground">{label}</p></div></CardContent></Card>)}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-blue-600" /> API keys</CardTitle><CardDescription>Give your own applications scoped access to the existing CRM REST API.</CardDescription></div><Button size="sm" onClick={() => setKeyDialogOpen(true)}><Plus className="mr-1.5 h-3.5 w-3.5" /> Create key</Button></div></CardHeader>
          <CardContent>
            {keys.isLoading ? <Skeleton className="h-24 w-full" /> : keys.data?.length ? <div className="space-y-3">{keys.data.map((item) => <div key={item.id} className="rounded-lg border p-3"><div className="flex items-start justify-between gap-3"><div><p className="font-medium">{item.name}</p><p className="mt-0.5 font-mono text-xs text-muted-foreground">{item.keyPrefix}...</p></div>{item.revokedAt ? <Badge variant="secondary">Revoked</Badge> : <Button size="sm" variant="outline" disabled={revokeKey.isPending} onClick={() => { if (window.confirm(`Revoke ${item.name}? This cannot be undone.`)) revokeKey.mutate(item.id) }}>Revoke</Button>}</div><p className="mt-2 text-xs text-muted-foreground">{item.permissions.join(', ')}</p><p className="mt-1 text-xs text-muted-foreground">Last used: {formatDateTime(item.lastUsedAt)}{item.expiresAt ? ` · Expires: ${formatDateTime(item.expiresAt)}` : ''}</p></div>)}</div> : <EmptyState title="No API keys" description="Create a scoped key for an application you control." icon={<KeyRound className="h-6 w-6" />} />}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle className="flex items-center gap-2"><Webhook className="h-4 w-4 text-violet-600" /> Outgoing webhooks</CardTitle><CardDescription>Receive signed CRM events in your own application.</CardDescription></div><Button size="sm" onClick={openCreateWebhook}><Plus className="mr-1.5 h-3.5 w-3.5" /> Add webhook</Button></div></CardHeader>
          <CardContent>
            {webhooks.isLoading ? <Skeleton className="h-24 w-full" /> : webhooks.data?.length ? <div className="space-y-3">{webhooks.data.map((item) => <div key={item.id} className="rounded-lg border p-3"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-medium">{item.name}</p><p className="truncate font-mono text-xs text-muted-foreground">{item.url}</p></div><Badge variant={item.isActive ? 'default' : 'secondary'} className={item.isActive ? 'bg-emerald-600' : ''}>{item.isActive ? 'Active' : 'Paused'}</Badge></div><p className="mt-2 truncate text-xs text-muted-foreground">{item.events.join(', ')}</p><p className="mt-1 text-xs text-muted-foreground">{item.failureCount} failures · Last delivery: {formatDateTime(item.lastDeliveryAt)}</p><div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => openEditWebhook(item)}>Edit</Button><Button size="sm" variant="outline" disabled={testWebhook.isPending} onClick={() => testWebhook.mutate(item.id)}><Send className="mr-1 h-3 w-3" /> Test</Button><Button size="sm" variant="outline" disabled={regenerateSecret.isPending} onClick={() => { if (window.confirm('Regenerate the signing secret? Your receiver must be updated.')) regenerateSecret.mutate(item.id) }}>New secret</Button><Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" disabled={deleteWebhook.isPending} onClick={() => { if (window.confirm(`Delete ${item.name}?`)) deleteWebhook.mutate(item.id) }}><Trash2 className="h-3.5 w-3.5" /></Button></div></div>)}</div> : <EmptyState title="No webhooks" description="Add a receiver URL to subscribe to CRM lifecycle events." icon={<Webhook className="h-6 w-6" />} />}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle>Webhook delivery history</CardTitle><CardDescription>Recent outgoing and inbound application messages.</CardDescription></div><Button size="sm" variant="outline" onClick={() => void deliveries.refetch()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh</Button></div></CardHeader>
        <CardContent>{deliveries.isLoading ? <Skeleton className="h-40 w-full" /> : deliveryRows.length ? <Table><TableHeader><TableRow><TableHead>Event</TableHead><TableHead>Direction</TableHead><TableHead>Endpoint</TableHead><TableHead>Status</TableHead><TableHead>When</TableHead></TableRow></TableHeader><TableBody>{deliveryRows.map((item, index) => <TableRow key={item.id ?? `${item.event}-${index}`}><TableCell className="font-mono text-xs">{item.event}</TableCell><TableCell className="capitalize">{item.direction}</TableCell><TableCell className="max-w-48 truncate text-xs">{item.endpoint?.name ?? 'Inbound application'}</TableCell><TableCell>{deliveryBadge(item.status)}</TableCell><TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(item.createdAt)}</TableCell></TableRow>)}</TableBody></Table> : <EmptyState title="No deliveries yet" description="Create a webhook and send a test delivery to see activity here." icon={<Clock3 className="h-6 w-6" />} />}</CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><div className="flex items-start justify-between"><div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300"><Sheet className="h-5 w-5" /></div><div><CardTitle>Google Sheets</CardTitle><CardDescription>Mirror CRM records into your master spreadsheet.</CardDescription></div></div>{google.isLoading ? <Skeleton className="h-6 w-20" /> : <Badge variant={connected ? 'default' : 'secondary'} className={connected ? 'bg-emerald-600' : ''}>{connected ? 'Connected' : 'Not connected'}</Badge>}</div></CardHeader>
          <CardContent className="space-y-4">{google.isError ? <ErrorState message={getErrorMessage(google.error)} onRetry={() => void google.refetch()} /> : google.isLoading ? <Skeleton className="h-20 w-full" /> : <><div className="space-y-2 text-xs"><div className="flex justify-between gap-3"><span className="text-muted-foreground">Spreadsheet</span><span className="truncate font-medium">{String(status.spreadsheetId ?? '—')}</span></div><div className="flex justify-between"><span className="text-muted-foreground">Last sync</span><span className="font-medium">{formatDateTime(status.lastSyncAt)}</span></div><div className="flex justify-between"><span className="text-muted-foreground">Status</span><span className={connected ? 'text-emerald-600' : 'text-amber-600'}>{connected ? 'Operational' : 'Setup required'}</span></div></div><Separator /><div className="flex flex-wrap gap-2"><Button size="sm" disabled={sync.isPending || !connected} onClick={() => sync.mutate()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> {sync.isPending ? 'Syncing…' : 'Sync now'}</Button><Button size="sm" variant="outline" disabled={resync.isPending || !connected} onClick={() => resync.mutate()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> {resync.isPending ? 'Resyncing…' : 'Full resync'}</Button></div></>}</CardContent>
        </Card>
        <Card>
          <CardHeader><div className="flex items-start justify-between"><div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-300"><Mail className="h-5 w-5" /></div><div><CardTitle>Email delivery</CardTitle><CardDescription>SMTP or Resend configuration for CRM notifications.</CardDescription></div></div><Badge variant={email.data?.configured ? 'default' : 'secondary'}>{email.data?.configured ? 'Configured' : 'Not configured'}</Badge></div></CardHeader>
          <CardContent className="space-y-3 text-xs">{email.isLoading ? <Skeleton className="h-16 w-full" /> : email.isError ? <p className="text-muted-foreground">Email status is unavailable. Check Settings for provider credentials.</p> : <><div className="flex justify-between"><span className="text-muted-foreground">Provider</span><span>{String(email.data?.provider ?? 'none')}</span></div><div className="flex justify-between"><span className="text-muted-foreground">From</span><span>{String(email.data?.from ?? '—')}</span></div><p className="rounded-lg bg-muted/50 p-3 text-muted-foreground">Configure provider credentials through server environment variables. Secrets never enter the browser.</p></>}</CardContent>
        </Card>
      </div>

      <Dialog open={keyDialogOpen} onOpenChange={setKeyDialogOpen}><DialogContent><DialogHeader><DialogTitle>Create application API key</DialogTitle><DialogDescription>Keys use the `x-api-key` header and can access only the selected CRM permissions.</DialogDescription></DialogHeader><div className="space-y-4"><Input placeholder="Key name, e.g. Website automation" value={keyName} onChange={(event) => setKeyName(event.target.value)} /><div className="max-h-52 space-y-2 overflow-y-auto rounded-lg border p-3">{PERMISSIONS.map((permission) => <label key={permission} className="flex cursor-pointer items-center gap-2 text-sm"><Checkbox checked={keyPermissions.includes(permission)} onCheckedChange={(checked) => setKeyPermissions((current) => checked ? [...new Set([...current, permission])] : current.filter((item) => item !== permission))} />{permission}</label>)}</div></div><DialogFooter><Button variant="outline" onClick={() => setKeyDialogOpen(false)}>Cancel</Button><Button disabled={!keyName.trim() || !keyPermissions.length || createKey.isPending} onClick={() => createKey.mutate()}>{createKey.isPending ? 'Creating…' : 'Create key'}</Button></DialogFooter></DialogContent></Dialog>

      <Dialog open={webhookDialogOpen} onOpenChange={setWebhookDialogOpen}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{editingWebhook ? 'Edit webhook' : 'Add webhook'}</DialogTitle><DialogDescription>TeamRefine posts signed JSON to this URL whenever one of the selected events occurs.</DialogDescription></DialogHeader><div className="space-y-4"><Input placeholder="Webhook name" value={webhook.name} onChange={(event) => setWebhook((current) => ({ ...current, name: event.target.value }))} /><Input placeholder="https://your-app.example/webhooks/teamrefine" value={webhook.url} onChange={(event) => setWebhook((current) => ({ ...current, url: event.target.value }))} /><div className="rounded-lg border p-3"><p className="mb-2 text-sm font-medium">Events</p><div className="grid gap-2 sm:grid-cols-2">{allEvents.map((event) => <label key={event} className="flex cursor-pointer items-center gap-2 text-xs"><Checkbox checked={webhook.events.includes(event)} onCheckedChange={(checked) => toggleEvent(event, Boolean(checked))} />{event === '*' ? 'All events (*)' : event}</label>)}</div></div><label className="flex cursor-pointer items-center gap-2 text-sm"><Checkbox checked={webhook.isActive} onCheckedChange={(checked) => setWebhook((current) => ({ ...current, isActive: Boolean(checked) }))} />Enable this webhook</label></div><DialogFooter><Button variant="outline" onClick={() => setWebhookDialogOpen(false)}>Cancel</Button><Button disabled={!webhook.name.trim() || !webhook.url.trim() || !webhook.events.length || saveWebhook.isPending} onClick={() => saveWebhook.mutate()}>{saveWebhook.isPending ? 'Saving…' : editingWebhook ? 'Save changes' : 'Create webhook'}</Button></DialogFooter></DialogContent></Dialog>

      <Dialog open={Boolean(credential)} onOpenChange={(open) => { if (!open) setCredential(null) }}><DialogContent hideClose><DialogHeader><DialogTitle>{credential?.label}</DialogTitle><DialogDescription>{credential?.description}</DialogDescription></DialogHeader><div className="flex gap-2 rounded-lg border bg-muted/30 p-3"><code className="min-w-0 flex-1 break-all text-xs">{credential?.value}</code><Button size="icon" variant="outline" aria-label="Copy credential" onClick={() => credential && copyValue(credential.value, credential.label)}><Copy className="h-4 w-4" /></Button></div><p className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300"><TriangleAlert className="h-4 w-4" />Store this value securely. It cannot be displayed again.</p><DialogFooter><Button onClick={() => setCredential(null)}>I copied it</Button></DialogFooter></DialogContent></Dialog>
    </div>
  )
}
