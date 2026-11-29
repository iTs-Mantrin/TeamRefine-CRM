import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { BadgeCheck, Plus, Receipt } from 'lucide-react'
import { PAYMENT_METHODS, PAYMENT_STATUSES } from '@/types'
import type { DataRecord, Payment } from '@/types'
import { api, getErrorMessage } from '@/lib/api'
import { asArray, displayName, downloadFile, formatCurrency, formatDate, pickStat } from '@/lib/utils'
import { useCreate, useDelete, useList, useUpdate } from '@/hooks/useCrud'
import { useDebounce } from '@/hooks/useDebounce'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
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

const fields: FieldDef[] = [
  { name: 'amount', label: 'Amount (₹)', type: 'number', step: '1', required: true },
  { name: 'clientId', label: 'Client ID', required: true },
  { name: 'projectId', label: 'Project ID' },
  { name: 'quotationId', label: 'Quotation ID' },
  { name: 'method', label: 'Method', type: 'select', options: PAYMENT_METHODS },
  { name: 'reference', label: 'Reference / transaction id' },
  { name: 'dueDate', label: 'Due date', type: 'date' },
  { name: 'paidDate', label: 'Paid date', type: 'date' },
  { name: 'notes', label: 'Notes', type: 'textarea' },
]

export function PaymentsPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState('createdAt')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [editing, setEditing] = useState<DataRecord | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Payment | null>(null)
  const debounced = useDebounce(search)

  const list = useList<Payment>('payments', { page, limit, search: debounced, sort, order, ...(status ? { status } : {}) })
  const allPayments = useQuery({ queryKey: ['payments', 'summary'], queryFn: () => api.get<unknown>('/payments', { limit: 500 }) })
  const finance = useQuery({ queryKey: ['analytics', 'financial'], queryFn: () => api.get<DataRecord>('/analytics/financial') })

  const create = useCreate<DataRecord>('payments')
  const update = useUpdate<DataRecord>('payments')
  const remove = useDelete<DataRecord>('payments')

  const payments = asArray<Payment>(allPayments.data)
  const received = payments.filter((item) => item.status === 'Paid').reduce((sum, item) => sum + Number(item.amount ?? 0), 0)
  const outstanding = payments.filter((item) => item.status !== 'Paid').reduce((sum, item) => sum + Number(item.amount ?? 0), 0)
  const overdue = payments.filter((item) => item.status === 'Overdue').reduce((sum, item) => sum + Number(item.amount ?? 0), 0)
  const summary = [
    {
      label: 'Contract value',
      value: formatCurrency(pickStat(finance.data, ['contractValue', 'totalContractValue', 'analytics.contractValue', 'totals.contractValue'])),
      tone: 'blue' as const,
    },
    { label: 'Received', value: formatCurrency(pickStat(finance.data, ['received', 'totalReceived', 'amountReceived']) || received), tone: 'emerald' as const },
    { label: 'Outstanding', value: formatCurrency(pickStat(finance.data, ['outstanding', 'pending', 'amountDue']) || outstanding), tone: 'amber' as const },
    { label: 'Overdue', value: formatCurrency(pickStat(finance.data, ['overdue', 'overdueAmount']) || overdue), tone: 'rose' as const },
  ]

  const confirm = async (payment: Payment) => {
    try {
      await api.post(`/payments/${payment.id}/confirm`, {})
      toast.success('Payment confirmed')
      void queryClient.invalidateQueries({ queryKey: ['payments'] })
      void queryClient.invalidateQueries({ queryKey: ['analytics', 'financial'] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const receipt = async (payment: Payment) => {
    try {
      const blob = await api.getBlob(`/payments/${payment.id}/receipt`)
      downloadFile(blob, `receipt-${payment.id}.pdf`)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const columns: DataTableColumn<Payment>[] = [
    { key: 'number', header: 'Payment', sortable: true, render: (item) => <span className="text-xs font-semibold">{item.number ?? item.id}</span> },
    { key: 'client', header: 'Client', render: (item) => <span className="text-xs">{displayName(item.client)}</span> },
    { key: 'amount', header: 'Amount', sortable: true, render: (item) => <span className="text-xs font-semibold tabular-nums">{formatCurrency(item.amount)}</span> },
    { key: 'method', header: 'Method', sortable: true, render: (item) => <span className="text-xs">{item.method ?? '—'}</span> },
    { key: 'status', header: 'Status', sortable: true, render: (item) => <StatusBadge value={item.status ?? 'Pending'} /> },
    { key: 'dueDate', header: 'Due', sortable: true, render: (item) => <span className="text-xs text-muted-foreground">{formatDate(item.dueDate)}</span> },
    {
      key: 'actions', header: '', className: 'w-32',
      render: (item) => (
        <div className="flex items-center gap-1" onClick={(event) => event.stopPropagation()}>
          {item.status !== 'Paid' && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => void confirm(item)}><BadgeCheck className="mr-1 h-3.5 w-3.5 text-emerald-500" />Confirm</Button>}
          <ActionMenu
            actions={[
              { label: 'Edit', onClick: () => { setEditing(item as DataRecord); setDialogOpen(true) } },
              { label: 'Download receipt', icon: <Receipt className="h-3.5 w-3.5" />, onClick: () => void receipt(item) },
              { label: 'Delete', destructive: true, onClick: () => setDeleteTarget(item) },
            ]}
          />
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments"
        description="Record incoming payments and keep receivables clear."
        actions={<Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true) }}><Plus className="h-4 w-4" /> Record payment</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summary.map((item) => <StatCard key={item.label} label={item.label} value={item.value} icon={<Receipt className="h-4 w-4" />} tone={item.tone} loading={allPayments.isLoading && finance.isLoading} />)}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect label="Status" value={status} options={PAYMENT_STATUSES} onChange={(value) => { setStatus(value); setPage(1) }} />
        {(status || search) && <Button variant="ghost" size="sm" onClick={() => { setStatus(''); setSearch(''); setPage(1) }}>Clear filters</Button>}
        <span className="ml-auto text-[11px] text-muted-foreground">New payments are always recorded as pending until confirmed.</span>
      </div>

      {list.isError ? (
        <Card><ErrorState message={getErrorMessage(list.error)} onRetry={() => void list.refetch()} /></Card>
      ) : (
        <DataTable
          columns={columns}
          data={list.data?.data ?? []}
          pagination={list.data?.pagination}
          loading={list.isLoading}
          page={page} limit={limit}
          search={search}
          onSearch={(value) => { setSearch(value); setPage(1) }}
          onPageChange={setPage}
          onLimitChange={(value) => { setLimit(value); setPage(1) }}
          sort={sort} order={order}
          onSort={(key) => {
            if (sort === key) setOrder(order === 'asc' ? 'desc' : 'asc')
            else { setSort(key); setOrder('asc') }
            setPage(1)
          }}
          searchPlaceholder="Search payments…"
          emptyTitle="No payments recorded"
        />
      )}

      <EntityDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'Edit payment' : 'Record payment'}
        description="Payments are recorded as pending. Confirm them separately once verified."
        fields={fields}
        initial={editing ? entityToForm(editing) : { status: 'Pending', method: 'Bank Transfer' }}
        onSubmit={async (values) => {
          try {
            if (editing?.id) await update.mutateAsync({ id: String(editing.id), ...values })
            else await create.mutateAsync({ ...values, status: 'Pending' })
            toast.success(editing ? 'Payment updated' : 'Payment recorded as pending')
            setDialogOpen(false)
            setEditing(null)
            void queryClient.invalidateQueries({ queryKey: ['payments', 'summary'] })
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
        loading={create.isPending || update.isPending}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete payment record?"
        destructive
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Payment deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />
    </div>
  )
}
