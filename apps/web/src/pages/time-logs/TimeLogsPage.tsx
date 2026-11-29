import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CheckCircle2, Clock3, Plus, Trash2 } from 'lucide-react'
import type { DataRecord } from '@/types'
import { api, getErrorMessage } from '@/lib/api'
import { asArray, displayName, formatDate, pickStat, recordId } from '@/lib/utils'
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
import { Input } from '@/components/ui/input'

const STATUS_OPTIONS = ['Draft', 'Submitted', 'Approved', 'Rejected'] as const

const fields: FieldDef[] = [
  { name: 'project', label: 'Project', type: 'entity', entityEndpoint: '/projects', required: true },
  { name: 'user', label: 'User', type: 'entity', entityEndpoint: '/team', required: true },
  { name: 'date', label: 'Date', type: 'date', required: true },
  { name: 'hours', label: 'Hours', type: 'number', step: '0.25', required: true },
  { name: 'description', label: 'Description', type: 'textarea', full: true },
  { name: 'billable', label: 'Billable', type: 'boolean' },
  { name: 'status', label: 'Status', type: 'select', options: STATUS_OPTIONS },
  { name: 'tags', label: 'Tags', type: 'tags', placeholder: 'design, backend' },
]

export function TimeLogsPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [sort, setSort] = useState('date')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<DataRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DataRecord | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)

  const { filters, setFilter, setFilters, reset, saved, saveCurrent, removeSaved } = useSavedFilters('time-logs', {
    search: '',
    status: '',
    project: '',
    user: '',
    from: '',
    to: '',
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
    ...(filters.user ? { user: filters.user } : {}),
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.to ? { to: filters.to } : {}),
  }), [page, limit, sort, order, debouncedSearch, filters])

  const list = useList<DataRecord>('time-logs', params)
  const summary = useQuery({ queryKey: ['time-logs', 'summary'], queryFn: () => api.get<DataRecord>('/time-logs/summary') })
  const create = useCreate<DataRecord>('time-logs')
  const update = useUpdate<DataRecord>('time-logs')
  const remove = useDelete<DataRecord>('time-logs')
  const approve = useAction<DataRecord>('time-logs', 'approve')

  const rows = list.data?.data ?? []
  const workload = asArray<DataRecord>((summary.data as any)?.workload ?? (summary.data as any)?.data?.workload)
  const totalHours = pickStat(summary.data, ['projectHealth.totalHours', 'totalHours', 'hours', 'workload.totalHours']) ||
    rows.reduce((sum, row) => sum + Number(row.hours ?? 0), 0)
  const billableHours = pickStat(summary.data, ['projectHealth.billableHours', 'billableHours']) ||
    rows.filter((row) => row.billable).reduce((sum, row) => sum + Number(row.hours ?? 0), 0)

  const submit = async (values: DataRecord) => {
    try {
      if (editing?.id) await update.mutateAsync({ id: String(editing.id), ...values })
      else await create.mutateAsync(values)
      toast.success(editing ? 'Time log updated' : 'Time log created')
      setDialogOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const doApprove = async (row: DataRecord) => {
    try {
      await approve.mutateAsync({ id: String(row.id), data: {} })
      toast.success('Time log approved')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const doBulkDelete = async () => {
    try {
      await Promise.all(selectedIds.map((id) => api.delete(`/time-logs/${id}`)))
      toast.success(`Deleted ${selectedIds.length} time log(s)`)
      setSelectedIds([])
      setBulkDeleteOpen(false)
      void queryClient.invalidateQueries({ queryKey: ['time-logs'] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const columns: DataTableColumn<DataRecord>[] = [
    { key: 'date', header: 'Date', sortable: true, render: (row) => <span className="text-xs">{formatDate(row.date)}</span> },
    { key: 'project', header: 'Project', render: (row) => <span className="text-xs font-medium">{displayName(row.project)}</span> },
    { key: 'user', header: 'User', render: (row) => <span className="text-xs">{displayName(row.user)}</span> },
    { key: 'hours', header: 'Hours', sortable: true, render: (row) => <span className="text-xs tabular-nums">{Number(row.hours ?? 0)}h</span> },
    { key: 'billable', header: 'Billable', render: (row) => <StatusBadge value={row.billable ? 'Billable' : 'Non-billable'} dot={false} /> },
    { key: 'status', header: 'Status', sortable: true, render: (row) => <StatusBadge value={String(row.status ?? 'Draft')} /> },
    {
      key: 'actions', header: '', className: 'w-12',
      render: (row) => (
        <ActionMenu
          actions={[
            { label: 'Edit', onClick: () => { setEditing(entityToForm(row)); setDialogOpen(true) } },
            { label: 'Approve', icon: <CheckCircle2 className="h-3.5 w-3.5" />, onClick: () => void doApprove(row), disabled: String(row.status) === 'Approved' },
            { label: 'Delete', icon: <Trash2 className="h-3.5 w-3.5" />, destructive: true, onClick: () => setDeleteTarget(row) },
          ]}
        />
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Time Logs"
        description="Track project effort, approvals, and workload."
        actions={<Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true) }}><Plus className="h-4 w-4" /> Log time</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Entries in view" value={list.data?.pagination.total ?? rows.length} icon={<Clock3 className="h-4 w-4" />} tone="blue" loading={list.isLoading} />
        <StatCard label="Total hours" value={`${totalHours.toFixed(1)}h`} icon={<Clock3 className="h-4 w-4" />} tone="emerald" loading={summary.isLoading || list.isLoading} />
        <StatCard label="Billable hours" value={`${billableHours.toFixed(1)}h`} icon={<Clock3 className="h-4 w-4" />} tone="violet" loading={summary.isLoading || list.isLoading} />
        <StatCard label="Workload items" value={workload.length} icon={<Clock3 className="h-4 w-4" />} tone="amber" loading={summary.isLoading} />
      </div>

      <div className="flex flex-col gap-3">
        <SavedFilterBar
          saved={saved}
          onApply={(view) => { setFilters(view.filters); setPage(1) }}
          onSave={(name) => saveCurrent(name)}
          onRemove={removeSaved}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={filters.search}
            onChange={(event) => { setFilter('search', event.target.value); setPage(1) }}
            placeholder="Search time logs..."
            className="h-9 w-full sm:w-[220px]"
          />
          <FilterSelect label="Status" value={filters.status} options={STATUS_OPTIONS} onChange={(value) => { setFilter('status', value); setPage(1) }} />
          <Input type="date" value={filters.from} onChange={(event) => { setFilter('from', event.target.value); setPage(1) }} className="h-9 w-[150px]" aria-label="From date" />
          <Input type="date" value={filters.to} onChange={(event) => { setFilter('to', event.target.value); setPage(1) }} className="h-9 w-[150px]" aria-label="To date" />
          {(filters.search || filters.status || filters.project || filters.user || filters.from || filters.to) && (
            <Button variant="ghost" size="sm" onClick={() => { reset(); setPage(1) }}>Clear filters</Button>
          )}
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
          bulkActions={<Button size="sm" variant="destructive" onClick={() => setBulkDeleteOpen(true)} disabled={!selectedIds.length}><Trash2 className="h-3.5 w-3.5" /> Delete selected</Button>}
          mobileCards
          mobileRender={(row) => (
            <Card className="w-full p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold">{displayName(row.project)}</p>
                  <p className="text-[11px] text-muted-foreground">{displayName(row.user)} · {formatDate(row.date)}</p>
                </div>
                <StatusBadge value={String(row.status ?? 'Draft')} />
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
                <span>{Number(row.hours ?? 0)}h</span>
                <span>{row.billable ? 'Billable' : 'Non-billable'}</span>
              </div>
              {row.description ? <p className="mt-2 text-xs text-muted-foreground">{String(row.description)}</p> : null}
            </Card>
          )}
          emptyTitle="No time logs found"
          searchPlaceholder="Search time logs..."
        />
      )}

      <EntityDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'Edit time log' : 'Log time'}
        fields={fields}
        initial={editing ? entityToForm({ ...editing, project: recordId(editing.project), user: recordId(editing.user) }) : { billable: true, status: 'Draft', date: new Date().toISOString().slice(0, 10) }}
        onSubmit={submit}
        loading={create.isPending || update.isPending}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete time log?"
        description="This time log entry will be removed."
        destructive
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Time log deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />

      <ConfirmationDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title="Delete selected time logs?"
        description={`${selectedIds.length} time log(s) will be permanently removed.`}
        destructive
        confirmLabel="Delete selected"
        onConfirm={() => void doBulkDelete()}
      />
    </div>
  )
}
