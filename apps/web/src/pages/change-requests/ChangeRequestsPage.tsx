import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { FileDiff, Gavel, Plus, Trash2 } from 'lucide-react'
import type { DataRecord } from '@/types'
import { api, getErrorMessage } from '@/lib/api'
import { displayName, formatCurrency, formatDate, recordId } from '@/lib/utils'
import { useAction, useCreate, useDelete, useList, useUpdate } from '@/hooks/useCrud'
import { useDebounce } from '@/hooks/useDebounce'
import { useSavedFilters } from '@/hooks/useSavedFilters'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { SavedFilterBar } from '@/components/shared/saved-filter-bar'
import { EntityDialog, type FieldDef } from '@/components/shared/entity-dialog'
import { entityToForm } from '@/components/shared/form-utils'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { FilterSelect } from '@/components/shared/filter-select'
import { ActionMenu } from '@/components/shared/action-menu'
import { StatusBadge } from '@/components/shared/status-badge'
import { StatCard } from '@/components/shared/stat-card'
import { ErrorState } from '@/components/shared/empty-state'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

const STATUS_OPTIONS = ['Pending', 'Approved', 'Rejected', 'In Review'] as const
const DECISION_OPTIONS = ['Approved', 'Rejected', 'In Review'] as const

const fields: FieldDef[] = [
  { name: 'project', label: 'Project', type: 'entity', entityEndpoint: '/projects', required: true },
  { name: 'client', label: 'Client', type: 'entity', entityEndpoint: '/clients' },
  { name: 'title', label: 'Title', required: true },
  { name: 'description', label: 'Description', type: 'textarea', full: true, required: true },
  { name: 'impact', label: 'Impact', type: 'textarea', full: true },
  { name: 'estimatedCost', label: 'Estimated cost', type: 'number', step: '1' },
  { name: 'estimatedDays', label: 'Estimated days', type: 'number', step: '1' },
]

export function ChangeRequestsPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [sort, setSort] = useState('createdAt')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<DataRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DataRecord | null>(null)
  const [decisionTarget, setDecisionTarget] = useState<DataRecord | null>(null)
  const [decisionStatus, setDecisionStatus] = useState('Approved')
  const [decisionNotes, setDecisionNotes] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)

  const { filters, setFilter, setFilters, reset, saved, saveCurrent, removeSaved } = useSavedFilters('change-requests', {
    search: '',
    status: '',
    project: '',
    client: '',
  })
  const debouncedSearch = useDebounce(filters.search)

  const params = useMemo(() => ({
    page,
    limit,
    sort,
    order,
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.project ? { project: filters.project } : {}),
    ...(filters.client ? { client: filters.client } : {}),
  }), [page, limit, sort, order, debouncedSearch, filters])

  const list = useList<DataRecord>('change-requests', params)
  const create = useCreate<DataRecord>('change-requests')
  const update = useUpdate<DataRecord>('change-requests')
  const remove = useDelete<DataRecord>('change-requests')
  const decide = useAction<DataRecord>('change-requests', 'decision')

  const rows = list.data?.data ?? []

  const submit = async (values: DataRecord) => {
    try {
      if (editing?.id) await update.mutateAsync({ id: String(editing.id), ...values })
      else await create.mutateAsync(values)
      toast.success(editing ? 'Change request updated' : 'Change request created')
      setDialogOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const submitDecision = async () => {
    if (!decisionTarget) return
    try {
      await decide.mutateAsync({ id: String(decisionTarget.id), data: { status: decisionStatus, ...(decisionNotes ? { notes: decisionNotes } : {}) } })
      toast.success('Decision recorded')
      setDecisionTarget(null)
      setDecisionNotes('')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const doBulkDelete = async () => {
    try {
      await Promise.all(selectedIds.map((id) => api.delete(`/change-requests/${id}`)))
      toast.success(`Deleted ${selectedIds.length} change request(s)`)
      setSelectedIds([])
      setBulkDeleteOpen(false)
      void queryClient.invalidateQueries({ queryKey: ['change-requests'] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const columns: DataTableColumn<DataRecord>[] = [
    { key: 'title', header: 'Request', sortable: true, render: (row) => (
      <div className="min-w-0"><p className="truncate text-xs font-semibold">{String(row.title ?? '')}</p><p className="truncate text-[11px] text-muted-foreground">{displayName(row.project)}</p></div>
    ) },
    { key: 'client', header: 'Client', render: (row) => <span className="text-xs">{displayName(row.client)}</span> },
    { key: 'status', header: 'Status', sortable: true, render: (row) => <StatusBadge value={String(row.status ?? 'Pending')} /> },
    { key: 'estimatedCost', header: 'Est. cost', sortable: true, render: (row) => <span className="text-xs tabular-nums">{row.estimatedCost != null ? formatCurrency(row.estimatedCost) : '—'}</span> },
    { key: 'estimatedDays', header: 'Est. days', sortable: true, render: (row) => <span className="text-xs tabular-nums">{row.estimatedDays != null ? `${row.estimatedDays}d` : '—'}</span> },
    { key: 'createdAt', header: 'Created', sortable: true, render: (row) => <span className="text-xs text-muted-foreground">{formatDate(row.createdAt)}</span> },
    {
      key: 'actions', header: '', className: 'w-12',
      render: (row) => (
        <ActionMenu
          actions={[
            { label: 'Edit', onClick: () => { setEditing(entityToForm(row)); setDialogOpen(true) } },
            { label: 'Decision', icon: <Gavel className="h-3.5 w-3.5" />, onClick: () => { setDecisionTarget(row); setDecisionStatus(String(row.status ?? 'Approved')) } },
            { label: 'Delete', icon: <Trash2 className="h-3.5 w-3.5" />, destructive: true, onClick: () => setDeleteTarget(row) },
          ]}
        />
      ),
    },
  ]

  const pending = rows.filter((row) => String(row.status ?? '').toLowerCase().includes('pending') || String(row.status ?? '').toLowerCase().includes('review')).length
  const approved = rows.filter((row) => String(row.status ?? '').toLowerCase().includes('approved')).length
  const estimatedTotal = rows.reduce((sum, row) => sum + Number(row.estimatedCost ?? 0), 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Change Requests"
        description="Review scope changes, impact, and decisions."
        actions={<Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true) }}><Plus className="h-4 w-4" /> New request</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Requests in view" value={list.data?.pagination.total ?? rows.length} icon={<FileDiff className="h-4 w-4" />} tone="blue" loading={list.isLoading} />
        <StatCard label="Pending/Review" value={pending} icon={<FileDiff className="h-4 w-4" />} tone="amber" loading={list.isLoading} />
        <StatCard label="Approved" value={approved} icon={<FileDiff className="h-4 w-4" />} tone="emerald" loading={list.isLoading} />
        <StatCard label="Estimated cost" value={formatCurrency(estimatedTotal)} icon={<FileDiff className="h-4 w-4" />} tone="violet" loading={list.isLoading} />
      </div>

      <div className="flex flex-col gap-3">
        <SavedFilterBar saved={saved} onApply={(view) => { setFilters(view.filters); setPage(1) }} onSave={(name) => saveCurrent(name)} onRemove={removeSaved} />
        <div className="flex flex-wrap items-center gap-2">
          <Input value={filters.search} onChange={(event) => { setFilter('search', event.target.value); setPage(1) }} placeholder="Search requests..." className="h-9 w-full sm:w-[220px]" />
          <FilterSelect label="Status" value={filters.status} options={STATUS_OPTIONS} onChange={(value) => { setFilter('status', value); setPage(1) }} />
          {(filters.search || filters.status || filters.project || filters.client) && <Button variant="ghost" size="sm" onClick={() => { reset(); setPage(1) }}>Clear filters</Button>}
        </div>
      </div>

      {list.isError ? (
        <Card><ErrorState message={getErrorMessage(list.error)} onRetry={() => void list.refetch()} /></Card>
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          pagination={list.data?.pagination}
          loading={list.isLoading}
          page={page}
          limit={limit}
          onPageChange={setPage}
          onLimitChange={(value) => { setLimit(value); setPage(1) }}
          sort={sort}
          order={order}
          onSort={(key) => {
            if (sort === key) setOrder(order === 'asc' ? 'desc' : 'asc')
            else { setSort(key); setOrder('asc') }
            setPage(1)
          }}
          selectable
          selectedIds={selectedIds}
          onSelectionChange={setSelectedIds}
          getRowId={(row) => String(row.id)}
          bulkActions={<Button size="sm" variant="destructive" onClick={() => setBulkDeleteOpen(true)}><Trash2 className="h-3.5 w-3.5" /> Delete selected</Button>}
          mobileCards
          mobileRender={(row) => (
            <Card className="w-full p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="truncate text-xs font-semibold">{String(row.title ?? '')}</p><p className="truncate text-[11px] text-muted-foreground">{displayName(row.project)} · {displayName(row.client)}</p></div>
                <StatusBadge value={String(row.status ?? 'Pending')} />
              </div>
              <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{String(row.description ?? '')}</p>
              <div className="mt-2 flex gap-3 text-[11px] text-muted-foreground">
                <span>{row.estimatedCost != null ? formatCurrency(row.estimatedCost) : '—'}</span>
                <span>{row.estimatedDays != null ? `${row.estimatedDays}d` : '—'}</span>
              </div>
            </Card>
          )}
          emptyTitle="No change requests found"
          searchPlaceholder="Search requests..."
        />
      )}

      <EntityDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'Edit change request' : 'New change request'}
        fields={fields}
        initial={editing ? entityToForm({ ...editing, project: recordId(editing.project), client: recordId(editing.client) }) : {}}
        onSubmit={submit}
        loading={create.isPending || update.isPending}
      />

      <Dialog open={Boolean(decisionTarget)} onOpenChange={(open) => { if (!open) setDecisionTarget(null) }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record decision</DialogTitle>
            <DialogDescription>{decisionTarget ? String(decisionTarget.title ?? 'Change request') : ''}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={decisionStatus} onValueChange={setDecisionStatus}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{DECISION_OPTIONS.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="decision-notes">Notes</Label>
              <Textarea id="decision-notes" value={decisionNotes} onChange={(event) => setDecisionNotes(event.target.value)} placeholder="Optional notes" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDecisionTarget(null)}>Cancel</Button>
            <Button onClick={() => void submitDecision()} disabled={decide.isPending}>Save decision</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete change request?"
        destructive
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Change request deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />

      <ConfirmationDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title="Delete selected change requests?"
        description={`${selectedIds.length} request(s) will be permanently removed.`}
        destructive
        confirmLabel="Delete selected"
        onConfirm={() => void doBulkDelete()}
      />
    </div>
  )
}
