import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bolt, Play, Plus, SlidersHorizontal, Trash2, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { api, getErrorMessage } from '@/lib/api'
import { formatDateTime } from '@/lib/utils'
import type { DataRecord } from '@/types'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { EntityDialog, type FieldDef } from '@/components/shared/entity-dialog'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { StatusBadge } from '@/components/shared/status-badge'
import { StatCard } from '@/components/shared/stat-card'
import { EmptyState, ErrorState } from '@/components/shared/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'

const AUTOMATION_TRIGGERS = ['lead.created', 'lead.status_changed', 'project.status_changed', 'quotation.sent', 'quotation.accepted', 'invoice.overdue', 'payment.received', 'task.completed', 'milestone.completed']

const ruleFields: FieldDef[] = [
  { name: 'name', label: 'Name', required: true },
  { name: 'trigger', label: 'Trigger', type: 'select', options: AUTOMATION_TRIGGERS, required: true },
  { name: 'description', label: 'Description', type: 'textarea', full: true },
  { name: 'conditions', label: 'Conditions (JSON)', type: 'textarea', full: true, placeholder: '{"status":"Won"}' },
  { name: 'actions', label: 'Actions (JSON)', type: 'textarea', full: true, required: true, placeholder: '[{"type":"notify","target":"owner"}]' },
  { name: 'priority', label: 'Priority', type: 'number', step: '1' },
  { name: 'isActive', label: 'Active', type: 'boolean' },
]

function stringifyJson(value: unknown, fallback: string): string {
  if (value === undefined || value === null || value === '') return fallback
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return fallback
  }
}

export function AutomationPage() {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<DataRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DataRecord | null>(null)
  const [previewEvent, setPreviewEvent] = useState(AUTOMATION_TRIGGERS[0])
  const [previewPayload, setPreviewPayload] = useState('{"name":"Sample lead","status":"New"}')
  const [leadInput, setLeadInput] = useState('{"budget":50000,"source":"Referral","status":"New"}')
  const [leadScore, setLeadScore] = useState<DataRecord | null>(null)
  const [stage, setStage] = useState('Planning')
  const [entityId, setEntityId] = useState('')
  const [slaAlerts, setSlaAlerts] = useState<DataRecord[] | null>(null)

  const rules = useQuery({ queryKey: ['automation', 'rules'], queryFn: () => api.get<DataRecord[]>('/automation') })

  const refetch = () => void queryClient.invalidateQueries({ queryKey: ['automation'] })

  const save = useMutation({
    mutationFn: async (values: DataRecord) => {
      let conditions: unknown = values.conditions
      let actions: unknown = values.actions
      if (typeof values.conditions === 'string' && values.conditions.trim()) conditions = JSON.parse(values.conditions)
      else if (typeof values.conditions === 'string') conditions = undefined
      if (typeof values.actions === 'string' && values.actions.trim()) actions = JSON.parse(values.actions)
      const payload = { ...values, conditions, actions }
      return editing?.id ? api.put(`/automation/${String(editing.id)}`, payload) : api.post('/automation', payload)
    },
    onSuccess: () => { toast.success(editing ? 'Rule updated' : 'Rule created'); setOpen(false); setEditing(null); refetch() },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const toggle = useMutation({
    mutationFn: (rule: DataRecord) => api.post(`/automation/${String(rule.id)}/toggle`, {}),
    onSuccess: () => { toast.success('Rule toggled'); refetch() },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/automation/${id}`),
    onSuccess: () => { toast.success('Rule deleted'); setDeleteTarget(null); refetch() },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const preview = useMutation({
    mutationFn: () => api.post<DataRecord>('/automation/preview', { event: previewEvent, payload: JSON.parse(previewPayload || '{}') }),
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const score = useMutation({
    mutationFn: () => api.post<DataRecord>('/automation/lead-score', { lead: JSON.parse(leadInput || '{}') }),
    onSuccess: (data) => setLeadScore(data),
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const sla = useMutation({
    mutationFn: () => api.post<DataRecord[]>('/automation/sla-alerts', {}),
    onSuccess: (data) => { setSlaAlerts(Array.isArray(data) ? data : (data as DataRecord).alerts as DataRecord[] ?? []); toast.success('SLA alerts generated') },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const stageTasks = useMutation({
    mutationFn: () => api.post<DataRecord>('/automation/stage-tasks', { stage, entityId }),
    onSuccess: () => toast.success('Stage tasks created'),
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const rows = Array.isArray(rules.data) ? rules.data : (rules.data as DataRecord | undefined)?.data as DataRecord[] ?? []

  const columns: DataTableColumn<DataRecord>[] = [
    { key: 'name', header: 'Rule', sortable: true, render: (row) => <div><p className="font-medium">{String(row.name ?? '—')}</p><p className="text-xs text-muted-foreground">{String(row.description ?? row.trigger ?? '')}</p></div> },
    { key: 'trigger', header: 'Trigger', render: (row) => <Badge variant="secondary">{String(row.trigger ?? '—')}</Badge> },
    { key: 'priority', header: 'Priority', render: (row) => <span className="text-xs">{String(row.priority ?? '—')}</span> },
    { key: 'isActive', header: 'Status', render: (row) => <StatusBadge value={row.isActive ? 'Active' : 'Inactive'} /> },
    { key: 'updatedAt', header: 'Updated', render: (row) => <span className="text-xs text-muted-foreground">{formatDateTime(row.updatedAt as string)}</span> },
    {
      key: 'actions', header: 'Actions', render: (row) => (
        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <Switch checked={Boolean(row.isActive)} onCheckedChange={() => toggle.mutate(row)} />
          <Button size="sm" variant="outline" onClick={() => { setEditing({ ...row, conditions: stringifyJson(row.conditions, ''), actions: stringifyJson(row.actions, '[]') }); setOpen(true) }}>Edit</Button>
          <Button size="icon-sm" variant="ghost" className="text-destructive" onClick={() => setDeleteTarget(row)}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader title="Automation" description="Manage workflow rules, preview triggers, score leads and run operational automations." actions={<Button size="sm" onClick={() => { setEditing({ isActive: true, priority: 10 }); setOpen(true) }}><Plus className="mr-1.5 h-3.5 w-3.5" />New rule</Button>} />

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard label="Total rules" value={rows.length} icon={<Bolt className="h-4 w-4" />} tone="blue" loading={rules.isLoading} />
        <StatCard label="Active" value={rows.filter((r) => r.isActive).length} icon={<Zap className="h-4 w-4" />} tone="emerald" loading={rules.isLoading} />
        <StatCard label="Triggers" value={AUTOMATION_TRIGGERS.length} icon={<SlidersHorizontal className="h-4 w-4" />} tone="violet" />
        <StatCard label="SLA alerts" value={slaAlerts?.length ?? 0} icon={<Play className="h-4 w-4" />} tone="amber" />
      </div>

      <Card>
        <CardHeader><CardTitle>Automation rules</CardTitle><CardDescription>Create, edit and toggle workflow rules.</CardDescription></CardHeader>
        <CardContent>
          {rules.isError ? <ErrorState message={getErrorMessage(rules.error)} onRetry={() => void rules.refetch()} /> : (
            <DataTable columns={columns} data={rows} loading={rules.isLoading} emptyTitle="No automation rules" emptyDescription="Create a rule to automate CRM workflows." />
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Trigger preview</CardTitle><CardDescription>Simulate an event payload against automation rules.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label>Event</Label>
              <Select value={previewEvent} onValueChange={setPreviewEvent}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{AUTOMATION_TRIGGERS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5"><Label>Payload (JSON)</Label><Textarea value={previewPayload} onChange={(e) => setPreviewPayload(e.target.value)} className="font-mono text-xs" rows={6} /></div>
            <Button size="sm" onClick={() => preview.mutate()} disabled={preview.isPending}>{preview.isPending ? 'Running…' : 'Preview'}</Button>
            {preview.data && <pre className="max-h-56 overflow-auto rounded-lg border bg-muted/40 p-3 text-xs">{stringifyJson(preview.data, '{}')}</pre>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Lead score calculator</CardTitle><CardDescription>Score a lead payload using automation logic.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5"><Label>Lead (JSON)</Label><Textarea value={leadInput} onChange={(e) => setLeadInput(e.target.value)} className="font-mono text-xs" rows={6} /></div>
            <Button size="sm" onClick={() => score.mutate()} disabled={score.isPending}>{score.isPending ? 'Calculating…' : 'Calculate score'}</Button>
            {leadScore && (
              <div className="rounded-lg border bg-muted/40 p-3">
                <p className="text-sm font-semibold">Score: {String((leadScore as DataRecord).score ?? (leadScore as DataRecord).total ?? JSON.stringify(leadScore))}</p>
                {(leadScore as DataRecord).grade && <p className="text-xs text-muted-foreground">Grade: {String((leadScore as DataRecord).grade)}</p>}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>SLA alerts</CardTitle><CardDescription>Generate and review SLA breach alerts.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <Button size="sm" onClick={() => sla.mutate()} disabled={sla.isPending}>{sla.isPending ? 'Generating…' : 'Generate SLA alerts'}</Button>
            {sla.isPending ? <Skeleton className="h-24 w-full" /> : slaAlerts ? (
              slaAlerts.length ? <div className="space-y-2 max-h-56 overflow-auto">{slaAlerts.map((a, i) => <div key={String(a.id ?? i)} className="rounded-lg border p-2 text-xs"><p className="font-medium">{String(a.title ?? a.entity ?? a.type ?? `Alert ${i + 1}`)}</p><p className="text-muted-foreground">{String(a.message ?? a.description ?? JSON.stringify(a))}</p></div>)}</div> : <EmptyState title="No SLA alerts" description="No alerts were returned." />
            ) : <p className="text-xs text-muted-foreground">Run the generator to fetch alerts.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Stage task runner</CardTitle><CardDescription>Create stage-based tasks for an entity.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Stage</Label><Input value={stage} onChange={(e) => setStage(e.target.value)} placeholder="e.g. Planning" /></div>
              <div className="space-y-1.5"><Label>Entity ID</Label><Input value={entityId} onChange={(e) => setEntityId(e.target.value)} placeholder="Project or entity id" /></div>
            </div>
            <Button size="sm" onClick={() => stageTasks.mutate()} disabled={stageTasks.isPending || !stage.trim() || !entityId.trim()}>{stageTasks.isPending ? 'Running…' : 'Run stage tasks'}</Button>
          </CardContent>
        </Card>
      </div>

      <EntityDialog
        open={open}
        onOpenChange={(v) => { setOpen(v); if (!v) setEditing(null) }}
        title={editing?.id ? 'Edit automation rule' : 'Create automation rule'}
        description="Define trigger, conditions and actions for this rule."
        fields={ruleFields}
        initial={editing}
        submitLabel={editing?.id ? 'Update rule' : 'Create rule'}
        loading={save.isPending}
        onSubmit={(values) => save.mutate(values)}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(v) => { if (!v) setDeleteTarget(null) }}
        title="Delete automation rule"
        description={`Delete "${String(deleteTarget?.name ?? 'this rule')}"? This action cannot be undone.`}
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleteTarget?.id && remove.mutate(String(deleteTarget.id))}
      />
    </div>
  )
}
