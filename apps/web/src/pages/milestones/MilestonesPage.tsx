import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CheckCircle2, Trash2 } from 'lucide-react'
import { MILESTONE_STATUSES } from '@/types'
import type { DataRecord, Milestone } from '@/types'
import { api, getErrorMessage } from '@/lib/api'
import { cn, displayName, formatDate, isOverdue } from '@/lib/utils'
import { useDelete, useList, useUpdate } from '@/hooks/useCrud'
import { useDebounce } from '@/hooks/useDebounce'
import { PageHeader } from '@/components/shared/page-header'
import { EntityDialog, type FieldDef } from '@/components/shared/entity-dialog'
import { entityToForm } from '@/components/shared/form-utils'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { FilterSelect } from '@/components/shared/filter-select'
import { ActionMenu } from '@/components/shared/action-menu'
import { StatusBadge } from '@/components/shared/status-badge'
import { EmptyState, ErrorState } from '@/components/shared/empty-state'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'

const fields: FieldDef[] = [
  { name: 'name', label: 'Milestone name', required: true },
  { name: 'projectId', label: 'Project ID', required: true },
  { name: 'status', label: 'Status', type: 'select', options: MILESTONE_STATUSES },
  { name: 'dueDate', label: 'Due date', type: 'date' },
  { name: 'amount', label: 'Amount', type: 'number', step: '1000' },
  { name: 'description', label: 'Description', type: 'textarea' },
]

export function MilestonesPage() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [editing, setEditing] = useState<DataRecord | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Milestone | null>(null)
  const debounced = useDebounce(search)

  const list = useList<Milestone>('milestones', { page: 1, limit: 300, search: debounced, sort: 'dueDate', order: 'asc', ...(status ? { status } : {}) })
  const update = useUpdate<DataRecord>('milestones')
  const remove = useDelete<DataRecord>('milestones')

  const grouped = (list.data?.data ?? []).reduce<Record<string, Milestone[]>>((acc, milestone) => {
    const key = displayName(milestone.project ?? milestone.projectId, 'Unassigned')
    ;(acc[key] ??= []).push(milestone)
    return acc
  }, {})

  const save = async (values: DataRecord) => {
    try {
      if (!editing?.id) return
      await update.mutateAsync({ id: String(editing.id), ...values })
      toast.success('Milestone updated')
      setDialogOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const approve = async (milestone: Milestone) => {
    try {
      await api.post(`/milestones/${milestone.id}/approve`, {})
      toast.success('Milestone approved')
      void queryClient.invalidateQueries({ queryKey: ['milestones'] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Milestones"
        description="Track deliverables and client approvals across projects."
      />

      <div className="flex flex-wrap items-center gap-2">
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search milestones…" className="w-full sm:max-w-xs" />
        <FilterSelect label="Status" value={status} options={MILESTONE_STATUSES} onChange={setStatus} />
        {(status || search) && <Button variant="ghost" size="sm" onClick={() => { setStatus(''); setSearch('') }}>Clear</Button>}
      </div>

      {list.isError ? (
        <Card><ErrorState message={getErrorMessage(list.error)} onRetry={() => void list.refetch()} /></Card>
      ) : list.isLoading ? (
        <div className="space-y-3">{[1, 2, 3].map((item) => <Skeleton key={item} className="h-40 w-full" />)}</div>
      ) : Object.keys(grouped).length === 0 ? (
        <Card><EmptyState title="No milestones found" description="Milestones are created automatically whenever a project's status changes." /></Card>
      ) : (
        <div className="space-y-5">
          {Object.entries(grouped).map(([projectName, items]) => (
            <Card key={projectName}>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle>{projectName}</CardTitle>
                <Badge variant="secondary">{items.length} milestones</Badge>
              </CardHeader>
              <CardContent>
                <div className="relative space-y-4 pl-6 before:absolute before:bottom-4 before:left-[7px] before:top-4 before:w-px before:bg-border">
                  {items.map((milestone) => (
                    <div key={String(milestone.id)} className="relative">
                      <span className={cn('absolute -left-[22px] top-2 h-3.5 w-3.5 rounded-full border-2 border-background ring-2', milestone.status === 'Approved' ? 'bg-emerald-500 ring-emerald-500/20' : milestone.status === 'Completed' ? 'bg-blue-500 ring-blue-500/20' : 'bg-muted-foreground/40 ring-muted/40')} />
                      <div className="flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold">{milestone.name ?? milestone.title}</p>
                          {milestone.description && <p className="mt-1 text-[11px] text-muted-foreground">{String(milestone.description)}</p>}
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <StatusBadge value={milestone.status ?? 'Pending'} />
                            <span className={cn('text-[11px]', isOverdue(milestone.dueDate ?? undefined) && milestone.status !== 'Approved' ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>
                              Due {formatDate(milestone.dueDate)}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Select value={milestone.status ?? 'Pending'} onValueChange={(value) => void update.mutateAsync({ id: String(milestone.id), status: value }).then(() => toast.success('Status updated')).catch((error) => toast.error(getErrorMessage(error)))}>
                            <SelectTrigger className="h-8 w-[130px] text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>{MILESTONE_STATUSES.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
                          </Select>
                          {milestone.status !== 'Approved' && (
                            <Button size="sm" variant="outline" onClick={() => void approve(milestone)}>
                              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Approve
                            </Button>
                          )}
                          <ActionMenu
                            actions={[
                              { label: 'Edit', onClick: () => { setEditing(milestone as DataRecord); setDialogOpen(true) } },
                              { label: 'Delete', destructive: true, icon: <Trash2 className="h-3.5 w-3.5" />, onClick: () => setDeleteTarget(milestone) },
                            ]}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <EntityDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'Edit milestone' : 'Create milestone'}
        fields={fields}
        initial={editing ? entityToForm({ ...editing, projectId: (editing.project as DataRecord)?.id ?? editing.projectId, name: editing.name ?? editing.title }) : null}
        onSubmit={save}
        loading={update.isPending}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete milestone?"
        description={deleteTarget ? `${deleteTarget.name ?? deleteTarget.title} will be removed.` : ''}
        destructive
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Milestone deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />
    </div>
  )
}
