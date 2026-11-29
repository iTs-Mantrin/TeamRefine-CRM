import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CheckCircle2, Download, FilePlus2, Plus, XCircle } from 'lucide-react'
import { QUOTATION_STATUSES } from '@/types'
import type { DataRecord, Quotation } from '@/types'
import { api, getErrorMessage } from '@/lib/api'
import { displayName, downloadFile, formatCurrency, formatDate } from '@/lib/utils'
import { useCreate, useDelete, useList, useUpdate } from '@/hooks/useCrud'
import { useDebounce } from '@/hooks/useDebounce'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { FilterSelect } from '@/components/shared/filter-select'
import { ActionMenu } from '@/components/shared/action-menu'
import { StatusBadge } from '@/components/shared/status-badge'
import { ErrorState } from '@/components/shared/empty-state'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { QuotationDialog } from '@/pages/quotations/QuotationDialog'

export function QuotationsPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState('createdAt')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [editing, setEditing] = useState<Quotation | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Quotation | null>(null)
  const debounced = useDebounce(search)

  const list = useList<Quotation>('quotations', { page, limit, search: debounced, sort, order, ...(status ? { status } : {}) })
  const create = useCreate<DataRecord>('quotations')
  const update = useUpdate<DataRecord>('quotations')
  const remove = useDelete<DataRecord>('quotations')

  const statusAction = async (quotation: Quotation, action: string) => {
    try {
      await api.post(`/quotations/${quotation.id}/${action}`, {})
      toast.success(`Quotation ${action}ed`)
      void queryClient.invalidateQueries({ queryKey: ['quotations'] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const pdf = async (quotation: Quotation) => {
    try {
      const blob = await api.getBlob(`/quotations/${quotation.id}/pdf`)
      downloadFile(blob, `quotation-${quotation.number ?? quotation.id}.pdf`)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const convert = async (quotation: Quotation) => {
    try {
      await api.post(`/quotations/${quotation.id}/convert`, {})
      toast.success('Converted to project')
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const columns: DataTableColumn<Quotation>[] = [
    { key: 'number', header: 'Number', sortable: true, render: (item) => <span className="text-xs font-semibold">{item.number ?? item.id}</span> },
    { key: 'title', header: 'Title', sortable: true, render: (item) => <span className="text-xs">{item.title ?? '—'}</span> },
    { key: 'client', header: 'Client', render: (item) => <span className="text-xs text-muted-foreground">{displayName(item.client)}</span> },
    { key: 'status', header: 'Status', sortable: true, render: (item) => <StatusBadge value={item.status ?? 'Draft'} /> },
    { key: 'total', header: 'Total', sortable: true, render: (item) => <span className="text-xs font-semibold tabular-nums">{formatCurrency(item.total)}</span> },
    { key: 'validUntil', header: 'Valid until', sortable: true, render: (item) => <span className="text-xs text-muted-foreground">{formatDate(item.validUntil)}</span> },
    {
      key: 'actions', header: '', className: 'w-12',
      render: (item) => (
        <ActionMenu
          actions={[
            { label: 'Edit', onClick: () => { setEditing(item); setDialogOpen(true) } },
            { label: 'Send', icon: <FilePlus2 className="h-3.5 w-3.5" />, onClick: () => void statusAction(item, 'send') },
            { label: 'Accept', icon: <CheckCircle2 className="h-3.5 w-3.5" />, onClick: () => void statusAction(item, 'accept') },
            { label: 'Reject', icon: <XCircle className="h-3.5 w-3.5" />, onClick: () => void statusAction(item, 'reject') },
            { label: 'Download PDF', icon: <Download className="h-3.5 w-3.5" />, onClick: () => void pdf(item) },
            { label: 'Convert to project', onClick: () => void convert(item) },
            { label: 'Delete', destructive: true, onClick: () => setDeleteTarget(item) },
          ]}
        />
      ),
    },
  ]

  const totalValue = (list.data?.data ?? []).reduce((sum, item) => sum + Number(item.total ?? 0), 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quotations"
        description="Build proposals, track approvals and convert wins into projects."
        actions={<Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true) }}><Plus className="h-4 w-4" /> New quotation</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { label: 'Quotations in view', value: list.data?.pagination.total ?? 0 },
          { label: 'Value in view', value: formatCurrency(totalValue) },
          { label: 'Accepted', value: (list.data?.data ?? []).filter((item) => item.status === 'Accepted').length },
        ].map((item) => (
          <Card key={item.label} className="p-4">
            <p className="text-xs text-muted-foreground">{item.label}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{item.value}</p>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect label="Status" value={status} options={QUOTATION_STATUSES} onChange={(value) => { setStatus(value); setPage(1) }} />
        {(status || search) && <Button variant="ghost" size="sm" onClick={() => { setStatus(''); setSearch(''); setPage(1) }}>Clear filters</Button>}
        <Badge variant="outline" className="ml-auto">Line-item based pricing</Badge>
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
          searchPlaceholder="Search quotations…"
          emptyTitle="No quotations found"
        />
      )}

      <QuotationDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        initial={editing}
        loading={create.isPending || update.isPending}
        onSubmit={async (values) => {
          try {
            if (editing?.id) await update.mutateAsync({ id: String(editing.id), ...values })
            else await create.mutateAsync(values)
            toast.success(editing ? 'Quotation updated' : 'Quotation created')
            setDialogOpen(false)
            setEditing(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete quotation?"
        destructive
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Quotation deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />
    </div>
  )
}
