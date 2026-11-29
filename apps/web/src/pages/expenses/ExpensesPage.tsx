import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CheckCircle2, Plus, Receipt, Trash2 } from 'lucide-react'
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
import { Input } from '@/components/ui/input'

const STATUS_OPTIONS = ['Pending', 'Approved', 'Rejected', 'Paid'] as const
const CATEGORY_OPTIONS = ['Software', 'Hardware', 'Travel', 'Meals', 'Office', 'Marketing', 'Contractor', 'Other'] as const
const PAYMENT_METHOD_OPTIONS = ['Cash', 'Card', 'Bank Transfer', 'UPI', 'Cheque', 'Other'] as const

const fields: FieldDef[] = [
  { name: 'title', label: 'Title', required: true },
  { name: 'category', label: 'Category', type: 'select', options: CATEGORY_OPTIONS, required: true },
  { name: 'amount', label: 'Amount', type: 'number', step: '1', required: true },
  { name: 'date', label: 'Date', type: 'date', required: true },
  { name: 'project', label: 'Project', type: 'entity', entityEndpoint: '/projects' },
  { name: 'vendor', label: 'Vendor' },
  { name: 'paymentMethod', label: 'Payment method', type: 'select', options: PAYMENT_METHOD_OPTIONS },
  { name: 'status', label: 'Status', type: 'select', options: STATUS_OPTIONS },
  { name: 'billable', label: 'Billable', type: 'boolean' },
  { name: 'receiptPath', label: 'Receipt path' },
  { name: 'notes', label: 'Notes', type: 'textarea', full: true },
]

export function ExpensesPage() {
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

  const { filters, setFilter, setFilters, reset, saved, saveCurrent, removeSaved } = useSavedFilters('expenses', {
    search: '',
    project: '',
    category: '',
    status: '',
    from: '',
    to: '',
  })
  const debouncedSearch = useDebounce(filters.search)

  const params = useMemo(() => ({
    page, limit, sort, order,
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    ...(filters.project ? { project: filters.project } : {}),
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.to ? { to: filters.to } : {}),
  }), [page, limit, sort, order, debouncedSearch, filters])

  const list = useList<DataRecord>('expenses', params)
  const create = useCreate<DataRecord>('expenses')
  const update = useUpdate<DataRecord>('expenses')
  const remove = useDelete<DataRecord>('expenses')
  const approve = useAction<DataRecord>('expenses', 'approve')

  const rows = list.data?.data ?? []

  const submit = async (values: DataRecord) => {
    try {
      if (editing?.id) await update.mutateAsync({ id: String(editing.id), ...values })
      else await create.mutateAsync(values)
      toast.success(editing ? 'Expense updated' : 'Expense created')
      setDialogOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const doApprove = async (row: DataRecord) => {
    try {
      await approve.mutateAsync({ id: String(row.id), data: {} })
      toast.success('Expense approved')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const doBulkDelete = async () => {
    try {
      await Promise.all(selectedIds.map((id) => api.delete(`/expenses/${id}`)))
      toast.success(`Deleted ${selectedIds.length} expense(s)`)
      setSelectedIds([])
      setBulkDeleteOpen(false)
      void queryClient.invalidateQueries({ queryKey: ['expenses'] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const columns: DataTableColumn<DataRecord>[] = [
    { key: 'title', header: 'Expense', sortable: true, render: (row) => (
      <div className="min-w-0"><p className="truncate text-xs font-semibold">{String(row.title ?? '')}</p><p className="truncate text-[11px] text-muted-foreground">{displayName(row.project)} · {String(row.vendor ?? '') || '—'}</p></div>
    ) },
    { key: 'category', header: 'Category', sortable: true, render: (row) => <span className="text-xs">{String(row.category ?? '—')}</span> },
    { key: 'amount', header: 'Amount', sortable: true, render: (row) => <span className="text-xs font-semibold tabular-nums">{formatCurrency(row.amount)}</span> },
    { key: 'date', header: 'Date', sortable: true, render: (row) => <span className="text-xs text-muted-foreground">{formatDate(row.date)}</span> },
    { key: 'billable', header: 'Billable', render: (row) => <StatusBadge value={row.billable ? 'Billable' : 'Non-billable'} dot={false} /> },
    { key: 'status', header: 'Status', sortable: true, render: (row) => <StatusBadge value={String(row.status ?? 'Pending')} /> },
    {
      key: 'actions', header: '', className: 'w-12',
      render: (row) => (
        <ActionMenu
          actions={[
            { label: 'Edit', onClick: () => { setEditing(entityToForm(row)); setDialogOpen(true) } },
            { label: 'Approve', icon: <CheckCircle2 className="h-3.5 w-3.5" />, onClick: () => void doApprove(row), disabled: String(row.status).toLowerCase() === 'approved' },
            { label: 'Delete', icon: <Trash2 className="h-3.5 w-3.5" />, destructive: true, onClick: () => setDeleteTarget(row) },
          ]}
        />
      ),
    },
  ]

  const total = rows.reduce((sum, row) => sum + Number(row.amount ?? 0), 0)
  const billable = rows.filter((row) => row.billable).reduce((sum, row) => sum + Number(row.amount ?? 0), 0)
  const approvedCount = rows.filter((row) => String(row.status ?? '').toLowerCase().includes('approved')).length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses"
        description="Capture project and operational expenses for review."
        actions={<Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true) }}><Plus className="h-4 w-4" /> Add expense</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Expenses in view" value={list.data?.pagination.total ?? rows.length} icon={<Receipt className="h-4 w-4" />} tone="blue" loading={list.isLoading} />
        <StatCard label="Total amount" value={formatCurrency(total)} icon={<Receipt className="h-4 w-4" />} tone="emerald" loading={list.isLoading} />
        <StatCard label="Billable amount" value={formatCurrency(billable)} icon={<Receipt className="h-4 w-4" />} tone="violet" loading={list.isLoading} />
        <StatCard label="Approved" value={approvedCount} icon={<Receipt className="h-4 w-4" />} tone="amber" loading={list.isLoading} />
      </div>

      <div className="flex flex-col gap-3">
        <SavedFilterBar saved={saved} onApply={(view) => { setFilters(view.filters); setPage(1) }} onSave={(name) => saveCurrent(name)} onRemove={removeSaved} />
        <div className="flex flex-wrap items-center gap-2">
          <Input value={filters.search} onChange={(event) => { setFilter('search', event.target.value); setPage(1) }} placeholder="Search expenses..." className="h-9 w-full sm:w-[220px]" />
          <FilterSelect label="Category" value={filters.category} options={CATEGORY_OPTIONS} onChange={(value) => { setFilter('category', value); setPage(1) }} />
          <FilterSelect label="Status" value={filters.status} options={STATUS_OPTIONS} onChange={(value) => { setFilter('status', value); setPage(1) }} />
          <Input type="date" value={filters.from} onChange={(e) => { setFilter('from', e.target.value); setPage(1) }} className="h-9 w-[150px]" aria-label="From date" />
          <Input type="date" value={filters.to} onChange={(e) => { setFilter('to', e.target.value); setPage(1) }} className="h-9 w-[150px]" aria-label="To date" />
          {(filters.search || filters.project || filters.category || filters.status || filters.from || filters.to) && <Button variant="ghost" size="sm" onClick={() => { reset(); setPage(1) }}>Clear filters</Button>}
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
                <div className="min-w-0"><p className="truncate text-xs font-semibold">{String(row.title ?? '')}</p><p className="truncate text-[11px] text-muted-foreground">{String(row.category ?? '')} · {formatDate(row.date)}</p></div>
                <StatusBadge value={String(row.status ?? 'Pending')} />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{displayName(row.project)}</span>
                <span className="font-semibold tabular-nums">{formatCurrency(row.amount)}</span>
              </div>
            </Card>
          )}
          emptyTitle="No expenses found"
          searchPlaceholder="Search expenses..."
        />
      )}

      <EntityDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'Edit expense' : 'Add expense'}
        fields={fields}
        initial={editing ? entityToForm({ ...editing, project: recordId(editing.project) }) : { status: 'Pending', billable: false, date: new Date().toISOString().slice(0, 10) }}
        onSubmit={submit}
        loading={create.isPending || update.isPending}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete expense?"
        destructive
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Expense deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />

      <ConfirmationDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title="Delete selected expenses?"
        description={`${selectedIds.length} expense(s) will be permanently removed.`}
        destructive
        confirmLabel="Delete selected"
        onConfirm={() => void doBulkDelete()}
      />
    </div>
  )
}
