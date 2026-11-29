import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { isBefore, isToday, startOfDay } from 'date-fns'
import { CalendarClock, CheckCircle2, Plus, Trash2 } from 'lucide-react'
import { FOLLOWUP_STATUSES, FOLLOWUP_TYPES } from '@/types'
import type { DataRecord, FollowUp } from '@/types'
import { getErrorMessage } from '@/lib/api'
import { cn, displayName, formatDate, formatRelative } from '@/lib/utils'
import { useCreate, useDelete, useList, useUpdate } from '@/hooks/useCrud'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { EntityDialog, type FieldDef } from '@/components/shared/entity-dialog'
import { entityToForm } from '@/components/shared/form-utils'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { ActionMenu } from '@/components/shared/action-menu'
import { StatusBadge } from '@/components/shared/status-badge'
import { ErrorState } from '@/components/shared/empty-state'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

const fields: FieldDef[] = [
  { name: 'title', label: 'Title', required: true, full: true },
  { name: 'leadId', label: 'Lead', type: 'entity', entityEndpoint: '/leads', entityLabelKey: 'name', placeholder: 'Search leads by name' },
  { name: 'clientId', label: 'Client', type: 'entity', entityEndpoint: '/clients', entityLabelKey: 'name', placeholder: 'Search clients by name' },
  { name: 'type', label: 'Type', type: 'select', options: FOLLOWUP_TYPES },
  { name: 'dueDate', label: 'Due date', type: 'date', required: true },
  { name: 'status', label: 'Status', type: 'select', options: FOLLOWUP_STATUSES },
  { name: 'assignedTo', label: 'Assign to', type: 'entity', entityEndpoint: '/team', entityLabelKey: 'name', placeholder: 'Search team members' },
  { name: 'notes', label: 'Notes', type: 'textarea' },
]

type Tab = 'today' | 'upcoming' | 'overdue' | 'completed' | 'all'

function followUpDate(item: FollowUp): Date | null {
  const value = item.dueDate ?? item.scheduledAt
  if (!value) return null
  const date = new Date(String(value))
  return Number.isNaN(date.getTime()) ? null : date
}

function relationLabel(value: unknown, codeKey: string): string {
  if (!value) return '—'
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  const record = value as Record<string, unknown>
  const name = displayName(value, '')
  const code = record[codeKey]
  if (name && code) return `${name} · ${code}`
  return name || (code ? String(code) : '—')
}

export function FollowUpsPage() {
  const [tab, setTab] = useState<Tab>('all')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<DataRecord | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [rescheduleTarget, setRescheduleTarget] = useState<FollowUp | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<FollowUp | null>(null)

  const list = useList<FollowUp>('followups', { page: 1, limit: 500, search, sort: 'dueDate', order: 'asc' })
  const create = useCreate<DataRecord>('followups')
  const update = useUpdate<DataRecord>('followups')
  const remove = useDelete<DataRecord>('followups')

  const filtered = useMemo(() => {
    const items = list.data?.data ?? []
    const today = startOfDay(new Date())
    return items.filter((item) => {
      const date = followUpDate(item)
      if (tab === 'completed') return item.status === 'Completed'
      if (tab === 'today') return date ? isToday(date) && item.status !== 'Completed' : false
      if (tab === 'overdue') return date ? isBefore(date, today) && item.status !== 'Completed' : false
      if (tab === 'upcoming') return date ? !isBefore(date, today) && !isToday(date) && item.status !== 'Completed' : false
      return true
    })
  }, [list.data, tab])

  const save = async (values: DataRecord) => {
    try {
      if (editing?.id) await update.mutateAsync({ id: String(editing.id), ...values })
      else await create.mutateAsync(values)
      toast.success(editing ? 'Follow-up updated' : 'Follow-up scheduled')
      setDialogOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const complete = async (item: FollowUp) => {
    try {
      await update.mutateAsync({ id: String(item.id), status: 'Completed', completedAt: new Date().toISOString() })
      toast.success('Follow-up completed')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const columns: DataTableColumn<FollowUp>[] = [
    {
      key: 'title', header: 'Follow-up', sortable: true,
      render: (item) => (
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold">{item.title ?? item.notes ?? item.type ?? 'Follow-up'}</p>
        </div>
      ),
    },
    { key: 'leadId', header: 'Lead', render: (item) => <span className="text-xs">{relationLabel(item.leadId, 'leadId')}</span> },
    { key: 'clientId', header: 'Client', render: (item) => <span className="text-xs">{relationLabel(item.clientId, 'clientId')}</span> },
    { key: 'type', header: 'Type', sortable: true, render: (item) => <span className="text-xs">{item.type ?? '—'}</span> },
    {
      key: 'dueDate', header: 'Due', sortable: true,
      render: (item) => {
        const date = followUpDate(item)
        const overdue = date ? isBefore(date, startOfDay(new Date())) && item.status !== 'Completed' : false
        return <span className={cn('text-xs', overdue ? 'font-medium text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>{formatDate(item.dueDate ?? item.scheduledAt)}</span>
      },
    },
    { key: 'status', header: 'Status', sortable: true, render: (item) => <StatusBadge value={item.status ?? 'Pending'} /> },
    { key: 'assignee', header: 'Owner', render: (item) => <span className="text-xs">{displayName(item.assignedTo ?? item.assigneeId)}</span> },
    { key: 'createdAt', header: 'Created', sortable: true, render: (item) => <span className="text-xs text-muted-foreground">{formatRelative(item.createdAt)}</span> },
    {
      key: 'actions', header: '', className: 'w-32',
      render: (item) => (
        <div className="flex items-center gap-1" onClick={(event) => event.stopPropagation()}>
          {item.status !== 'Completed' && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => void complete(item)}><CheckCircle2 className="mr-1 h-3.5 w-3.5 text-emerald-500" />Complete</Button>}
          <ActionMenu
            actions={[
              { label: 'Edit', onClick: () => { setEditing(item as DataRecord); setDialogOpen(true) } },
              { label: 'Reschedule', icon: <CalendarClock className="h-3.5 w-3.5" />, onClick: () => setRescheduleTarget(item) },
              { label: 'Delete', destructive: true, icon: <Trash2 className="h-3.5 w-3.5" />, onClick: () => setDeleteTarget(item) },
            ]}
          />
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Follow-ups"
        description="Never lose track of a promised check-in."
        actions={<Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true) }}><Plus className="h-4 w-4" /> Schedule follow-up</Button>}
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
          <TabsList>
            <TabsTrigger value="today">Today</TabsTrigger>
            <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
            <TabsTrigger value="overdue">Overdue</TabsTrigger>
            <TabsTrigger value="completed">Completed</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search follow-ups…" className="w-full sm:max-w-xs" />
      </div>

      {list.isError ? (
        <Card><ErrorState message={getErrorMessage(list.error)} onRetry={() => void list.refetch()} /></Card>
      ) : (
        <DataTable
          columns={columns}
          data={filtered}
          loading={list.isLoading}
          search={search}
          onSearch={setSearch}
          searchPlaceholder="Search follow-ups…"
          emptyTitle="No follow-ups in this view"
          emptyDescription="Try a different tab or schedule a new follow-up."
        />
      )}

      <EntityDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'Edit follow-up' : 'Schedule follow-up'}
        fields={fields}
        initial={editing ? entityToForm(editing) : { status: 'Pending', type: 'Phone call', dueDate: new Date().toISOString().slice(0, 10) }}
        onSubmit={save}
        loading={create.isPending || update.isPending}
      />

      <EntityDialog
        open={Boolean(rescheduleTarget)}
        onOpenChange={(open) => !open && setRescheduleTarget(null)}
        title="Reschedule follow-up"
        description={rescheduleTarget ? `Choose a new date for ${rescheduleTarget.title ?? 'this follow-up'}.` : ''}
        fields={[{ name: 'dueDate', label: 'New due date', type: 'date', required: true }, { name: 'notes', label: 'Notes', type: 'textarea' }]}
        initial={{ dueDate: rescheduleTarget?.dueDate ? String(rescheduleTarget.dueDate).slice(0, 10) : '' }}
        submitLabel="Reschedule"
        onSubmit={async (values) => {
          if (!rescheduleTarget) return
          try {
            await update.mutateAsync({ id: String(rescheduleTarget.id), ...values, status: 'Rescheduled' })
            toast.success('Follow-up rescheduled')
            setRescheduleTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete follow-up?"
        destructive
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Follow-up deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />
    </div>
  )
}
