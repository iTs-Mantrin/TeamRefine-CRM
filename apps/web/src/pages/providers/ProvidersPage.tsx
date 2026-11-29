import { useMutation, useQuery } from '@tanstack/react-query'
import { Link2, PlugZap, RefreshCw, Unplug } from 'lucide-react'
import { toast } from 'sonner'
import { api, getErrorMessage } from '@/lib/api'
import { asArray } from '@/lib/utils'
import type { DataRecord } from '@/types'
import { PageHeader } from '@/components/shared/page-header'
import { StatCard } from '@/components/shared/stat-card'
import { EmptyState, ErrorState } from '@/components/shared/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export function ProvidersPage() {
  const providers = useQuery({ queryKey: ['integration-providers'], queryFn: () => api.get<DataRecord>('/integration-providers') })
  const schema = useQuery({ queryKey: ['integration-providers', 'schema'], queryFn: () => api.get<DataRecord[]>('/integration-providers/config/schema') })

  const connect = useMutation({
    mutationFn: (provider: string) => api.post(`/integration-providers/${provider}/connect`, {}),
    onSuccess: () => { toast.success('Provider connected'); void providers.refetch() },
    onError: (error) => toast.error(getErrorMessage(error)),
  })
  const disconnect = useMutation({
    mutationFn: (provider: string) => api.post(`/integration-providers/${provider}/disconnect`, {}),
    onSuccess: () => { toast.success('Provider disconnected'); void providers.refetch() },
    onError: (error) => toast.error(getErrorMessage(error)),
  })
  const sync = useMutation({
    mutationFn: (provider: string) => api.post(`/integration-providers/${provider}/sync`, {}),
    onSuccess: () => { toast.success('Provider sync started'); void providers.refetch() },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const list = asArray<DataRecord>((providers.data as DataRecord | undefined)?.providers ?? providers.data)
  const schemaRows: DataRecord[] = asArray<DataRecord>(schema.data).flatMap((entry) => {
    const provider = String(entry.provider ?? '')
    const keys = asArray<string>(entry.envKeys ?? entry.keys ?? entry.fields)
    return keys.map((key) => ({ provider, key: String(key), type: 'string', required: true, description: `${provider} configuration key` }))
  })

  return (
    <div className="space-y-6">
      <PageHeader title="Integration providers" description="Browse provider catalog, connection status and environment configuration schema." actions={<Button size="sm" variant="outline" onClick={() => { void providers.refetch(); void schema.refetch() }}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />Refresh</Button>} />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label="Providers" value={list.length} icon={<PlugZap className="h-4 w-4" />} tone="blue" loading={providers.isLoading} />
        <StatCard label="Connected" value={list.filter((p) => p.connected).length} icon={<Link2 className="h-4 w-4" />} tone="emerald" loading={providers.isLoading} />
        <StatCard label="Configured" value={list.filter((p) => p.configured).length} icon={<Unplug className="h-4 w-4" />} tone="amber" loading={providers.isLoading} />
      </div>

      {providers.isError ? <Card><ErrorState message={getErrorMessage(providers.error)} onRetry={() => void providers.refetch()} /></Card> : providers.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-44 w-full rounded-xl" />)}</div>
      ) : list.length === 0 ? (
        <Card><EmptyState title="No providers available" description="The provider catalog is empty or unavailable." /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((provider) => {
            const id = String(provider.id ?? provider.key ?? provider.provider ?? provider.name ?? 'provider')
            const name = String(provider.name ?? provider.title ?? id)
            const features = asArray<string>(provider.features)
            const busy = connect.isPending || disconnect.isPending || sync.isPending
            return (
              <Card key={id}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{name}</CardTitle>
                      <CardDescription>{String(provider.category ?? provider.type ?? 'Integration')}</CardDescription>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge variant={provider.connected ? 'default' : 'secondary'} className={provider.connected ? 'bg-emerald-600' : ''}>{provider.connected ? 'Connected' : 'Disconnected'}</Badge>
                      {provider.configured !== undefined && <Badge variant="outline">{provider.configured ? 'Configured' : 'Not configured'}</Badge>}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {provider.description && <p className="text-xs text-muted-foreground">{String(provider.description)}</p>}
                  {features.length > 0 && <div className="flex flex-wrap gap-1.5">{features.slice(0, 6).map((feature) => <Badge key={feature} variant="secondary">{String(feature)}</Badge>)}</div>}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button size="sm" disabled={busy || Boolean(provider.connected)} onClick={() => connect.mutate(id)}>Connect</Button>
                    <Button size="sm" variant="outline" disabled={busy || !provider.connected} onClick={() => disconnect.mutate(id)}>Disconnect</Button>
                    <Button size="sm" variant="outline" disabled={busy || !provider.connected} onClick={() => sync.mutate(id)}><RefreshCw className="mr-1 h-3.5 w-3.5" />Sync</Button>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      <Card>
        <CardHeader><CardTitle>Environment schema</CardTitle><CardDescription>Configuration fields expected by each integration provider.</CardDescription></CardHeader>
        <CardContent>
          {schema.isLoading ? <Skeleton className="h-40 w-full" /> : schema.isError ? <ErrorState message={getErrorMessage(schema.error)} onRetry={() => void schema.refetch()} /> : schemaRows.length === 0 ? <EmptyState title="No schema available" description="Provider config schema was not returned." /> : (
            <Table>
              <TableHeader><TableRow><TableHead>Provider</TableHead><TableHead>Key</TableHead><TableHead>Type</TableHead><TableHead>Required</TableHead><TableHead>Description</TableHead></TableRow></TableHeader>
              <TableBody>
                {schemaRows.map((row, index) => (
                  <TableRow key={`${String(row.provider)}-${String(row.key ?? row.name ?? index)}`}>
                    <TableCell className="font-medium">{String(row.provider)}</TableCell>
                    <TableCell className="font-mono text-xs">{String(row.key ?? row.name ?? '—')}</TableCell>
                    <TableCell className="text-xs">{String(row.type ?? row.format ?? '—')}</TableCell>
                    <TableCell className="text-xs">{row.required ? 'Yes' : 'No'}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{String(row.description ?? row.help ?? '—')}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
