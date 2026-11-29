import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Banknote, Download, FileText, Plus, Send, Trash2 } from 'lucide-react'
import type { DataRecord } from '@/types'
import { api, getErrorMessage } from '@/lib/api'
import { displayName, downloadFile, formatCurrency, formatDate, recordId } from '@/lib/utils'
import { useAction, useCreate, useDelete, useList, useUpdate } from '@/hooks/useCrud'
import { useDebounce } from '@/hooks/useDebounce'
import { useSavedFilters } from '@/hooks/useSavedFilters'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { SavedFilterBar } from '@/components/shared/saved-filter-bar'
import { EntityPicker } from '@/components/shared/entity-picker'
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

const STATUS_OPTIONS = ['Draft', 'Sent', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled'] as const

interface LineItem { description: string; quantity: number; rate: number; amount: number }

const emptyItem = (): LineItem => ({ description: '', quantity: 1, rate: 0, amount: 0 })

function InvoiceDialog({
  open,
  onOpenChange,
  initial,
  onSubmit,
  loading,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initial?: DataRecord | null
  onSubmit: (values: DataRecord) => void
  loading?: boolean
}) {
  const [form, setForm] = useState<DataRecord>({})
  const [items, setItems] = useState<LineItem[]>([emptyItem()])

  useEffect(() => {
    if (!open) return
    const initItems = Array.isArray(initial?.lineItems) && initial.lineItems.length
      ? initial.lineItems.map((item: any) => {
          const quantity = Number(item?.quantity ?? 1)
          const rate = Number(item?.rate ?? 0)
          return { description: String(item?.description ?? ''), quantity, rate, amount: Number(item?.amount ?? quantity * rate) }
        })
      : [emptyItem()]
    setForm(initial ? {
      client: recordId(initial.client) ?? '',
      project: recordId(initial.project) ?? '',
      quotation: recordId(initial.quotation) ?? '',
      issueDate: initial.issueDate ? String(initial.issueDate).slice(0, 10) : '',
      dueDate: initial.dueDate ? String(initial.dueDate).slice(0, 10) : '',
      status: String(initial.status ?? 'Draft'),
      taxRate: Number(initial.taxRate ?? 0),
      notes: String(initial.notes ?? ''),
    } : { client: '', project: '', quotation: '', issueDate: '', dueDate: '', status: 'Draft', taxRate: 0, notes: '' })
    setItems(initItems)
  }, [open, initial])

  const updateItem = (index: number, key: keyof LineItem, value: string) => {
    setItems((current) => current.map((item, i) => {
      if (i !== index) return item
      if (key === 'description') return { ...item, description: value }
      const next = { ...item, [key]: Number(value) } as LineItem
      next.amount = Number(next.quantity || 0) * Number(next.rate || 0)
      return next
    }))
  }

  const subtotal = items.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.rate || 0), 0)
  const taxRate = Number(form.taxRate || 0)
  const tax = (subtotal * taxRate) / 100
  const total = subtotal + tax

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial ? 'Edit invoice' : 'Create invoice'}</DialogTitle>
          <DialogDescription>Set line items and totals are calculated automatically.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Client</Label><EntityPicker endpoint="/clients" value={String(form.client ?? '')} onChange={(v) => setForm({ ...form, client: v })} placeholder="Select client" /></div>
          <div className="space-y-1.5"><Label>Project</Label><EntityPicker endpoint="/projects" value={String(form.project ?? '')} onChange={(v) => setForm({ ...form, project: v })} placeholder="Select project" /></div>
          <div className="space-y-1.5"><Label>Quotation</Label><EntityPicker endpoint="/quotations" value={String(form.quotation ?? '')} onChange={(v) => setForm({ ...form, quotation: v })} placeholder="Select quotation" /></div>
          <div className="space-y-1.5"><Label>Status</Label>
            <Select value={String(form.status ?? 'Draft')} onValueChange={(v) => setForm({ ...form, status: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{STATUS_OPTIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="inv-issue">Issue date</Label><Input id="inv-issue" type="date" value={String(form.issueDate ?? '')} onChange={(e) => setForm({ ...form, issueDate: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="inv-due">Due date</Label><Input id="inv-due" type="date" value={String(form.dueDate ?? '')} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Line items</Label>
            <Button type="button" size="sm" variant="outline" onClick={() => setItems([...items, emptyItem()])}><Plus className="mr-1 h-3.5 w-3.5" /> Add item</Button>
          </div>
          <div className="space-y-2">
            {items.map((item, index) => (
              <div key={index} className="grid gap-2 rounded-lg border p-2 sm:grid-cols-[1fr_80px_110px_110px_32px]">
                <Input value={item.description} placeholder="Description" onChange={(e) => updateItem(index, 'description', e.target.value)} />
                <Input type="number" min={1} value={item.quantity} placeholder="Qty" onChange={(e) => updateItem(index, 'quantity', e.target.value)} />
                <Input type="number" min={0} step="1" value={item.rate} placeholder="Rate" onChange={(e) => updateItem(index, 'rate', e.target.value)} />
                <div className="flex items-center justify-end px-2 text-xs font-medium tabular-nums">{formatCurrency(item.quantity * item.rate)}</div>
                <Button type="button" size="icon-sm" variant="ghost" disabled={items.length === 1} onClick={() => setItems(items.filter((_, i) => i !== index))}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="inv-tax">Tax rate (%)</Label><Input id="inv-tax" type="number" min={0} value={Number(form.taxRate ?? 0)} onChange={(e) => setForm({ ...form, taxRate: e.target.value })} /></div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="inv-notes">Notes</Label><Textarea id="inv-notes" value={String(form.notes ?? '')} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        </div>

        <div className="rounded-xl bg-muted/60 p-4">
          <div className="flex justify-between text-xs"><span className="text-muted-foreground">Subtotal</span><span className="tabular-nums">{formatCurrency(subtotal)}</span></div>
          <div className="mt-1 flex justify-between text-xs"><span className="text-muted-foreground">Tax ({taxRate}%)</span><span className="tabular-nums">{formatCurrency(tax)}</span></div>
          <div className="mt-2 flex justify-between border-t pt-2 text-sm font-semibold"><span>Total</span><span className="tabular-nums">{formatCurrency(total)}</span></div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>Cancel</Button>
          <Button
            disabled={loading}
            onClick={() => onSubmit({
              client: form.client || undefined,
              project: form.project || undefined,
              quotation: form.quotation || undefined,
              issueDate: form.issueDate || undefined,
              dueDate: form.dueDate || undefined,
              status: form.status || 'Draft',
              lineItems: items.filter((item) => item.description.trim()).map((item) => ({ description: item.description, quantity: Number(item.quantity || 0), rate: Number(item.rate || 0), amount: Number(item.quantity || 0) * Number(item.rate || 0) })),
              taxRate,
              notes: form.notes || undefined,
            })}
          >
            {initial ? 'Save changes' : 'Create invoice'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function InvoicesPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [sort, setSort] = useState('issueDate')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<DataRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DataRecord | null>(null)
  const [paymentTarget, setPaymentTarget] = useState<DataRecord | null>(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)

  const { filters, setFilter, setFilters, reset, saved, saveCurrent, removeSaved } = useSavedFilters('invoices', {
    search: '',
    client: '',
    project: '',
    status: '',
    from: '',
    to: '',
  })
  const debouncedSearch = useDebounce(filters.search)

  const params = useMemo(() => ({
    page, limit, sort, order,
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    ...(filters.client ? { client: filters.client } : {}),
    ...(filters.project ? { project: filters.project } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.to ? { to: filters.to } : {}),
  }), [page, limit, sort, order, debouncedSearch, filters])

  const list = useList<DataRecord>('invoices', params)
  const create = useCreate<DataRecord>('invoices')
  const update = useUpdate<DataRecord>('invoices')
  const remove = useDelete<DataRecord>('invoices')
  const send = useAction<DataRecord>('invoices', 'send')
  const recordPayment = useAction<DataRecord>('invoices', 'payment')

  const rows = list.data?.data ?? []

  const submit = async (values: DataRecord) => {
    try {
      if (editing?.id) await update.mutateAsync({ id: String(editing.id), ...values })
      else await create.mutateAsync(values)
      toast.success(editing ? 'Invoice updated' : 'Invoice created')
      setDialogOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const doSend = async (row: DataRecord) => {
    try {
      await send.mutateAsync({ id: String(row.id), data: {} })
      toast.success('Invoice sent')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const doPdf = async (row: DataRecord) => {
    try {
      const blob = await api.getBlob(`/invoices/${row.id}/pdf`)
      downloadFile(blob, `invoice-${row.number ?? row.id}.pdf`)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const doRecordPayment = async () => {
    if (!paymentTarget) return
    const amount = Number(paymentAmount)
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid payment amount')
      return
    }
    try {
      await recordPayment.mutateAsync({ id: String(paymentTarget.id), data: { amount } })
      toast.success('Payment recorded')
      setPaymentTarget(null)
      setPaymentAmount('')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const doBulkDelete = async () => {
    try {
      await Promise.all(selectedIds.map((id) => api.delete(`/invoices/${id}`)))
      toast.success(`Deleted ${selectedIds.length} invoice(s)`)
      setSelectedIds([])
      setBulkDeleteOpen(false)
      void queryClient.invalidateQueries({ queryKey: ['invoices'] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const columns: DataTableColumn<DataRecord>[] = [
    { key: 'number', header: 'Invoice', sortable: true, render: (row) => <span className="text-xs font-semibold">{String(row.number ?? row.id)}</span> },
    { key: 'client', header: 'Client', render: (row) => <span className="text-xs">{displayName(row.client)}</span> },
    { key: 'project', header: 'Project', render: (row) => <span className="text-xs text-muted-foreground">{displayName(row.project)}</span> },
    { key: 'status', header: 'Status', sortable: true, render: (row) => <StatusBadge value={String(row.status ?? 'Draft')} /> },
    { key: 'total', header: 'Total', sortable: true, render: (row) => <span className="text-xs font-semibold tabular-nums">{formatCurrency(row.total ?? row.amount ?? 0)}</span> },
    { key: 'dueDate', header: 'Due', sortable: true, render: (row) => <span className="text-xs text-muted-foreground">{formatDate(row.dueDate)}</span> },
    {
      key: 'actions', header: '', className: 'w-12',
      render: (row) => (
        <ActionMenu
          actions={[
            { label: 'Edit', onClick: () => { setEditing(row); setDialogOpen(true) } },
            { label: 'Send', icon: <Send className="h-3.5 w-3.5" />, onClick: () => void doSend(row) },
            { label: 'Record payment', icon: <Banknote className="h-3.5 w-3.5" />, onClick: () => { setPaymentTarget(row); setPaymentAmount('') } },
            { label: 'Download PDF', icon: <Download className="h-3.5 w-3.5" />, onClick: () => void doPdf(row) },
            { label: 'Delete', icon: <Trash2 className="h-3.5 w-3.5" />, destructive: true, onClick: () => setDeleteTarget(row) },
          ]}
        />
      ),
    },
  ]

  const totalValue = rows.reduce((sum, row) => sum + Number(row.total ?? row.amount ?? 0), 0)
  const paidCount = rows.filter((row) => String(row.status ?? '').toLowerCase().includes('paid')).length
  const overdueCount = rows.filter((row) => String(row.status ?? '').toLowerCase().includes('overdue')).length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices"
        description="Issue invoices, track payments, and manage receivables."
        actions={<Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true) }}><Plus className="h-4 w-4" /> New invoice</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Invoices in view" value={list.data?.pagination.total ?? rows.length} icon={<FileText className="h-4 w-4" />} tone="blue" loading={list.isLoading} />
        <StatCard label="Total value" value={formatCurrency(totalValue)} icon={<FileText className="h-4 w-4" />} tone="emerald" loading={list.isLoading} />
        <StatCard label="Paid" value={paidCount} icon={<FileText className="h-4 w-4" />} tone="violet" loading={list.isLoading} />
        <StatCard label="Overdue" value={overdueCount} icon={<FileText className="h-4 w-4" />} tone="rose" loading={list.isLoading} />
      </div>

      <div className="flex flex-col gap-3">
        <SavedFilterBar saved={saved} onApply={(view) => { setFilters(view.filters); setPage(1) }} onSave={(name) => saveCurrent(name)} onRemove={removeSaved} />
        <div className="flex flex-wrap items-center gap-2">
          <Input value={filters.search} onChange={(event) => { setFilter('search', event.target.value); setPage(1) }} placeholder="Search invoices..." className="h-9 w-full sm:w-[220px]" />
          <FilterSelect label="Status" value={filters.status} options={STATUS_OPTIONS} onChange={(value) => { setFilter('status', value); setPage(1) }} />
          <Input type="date" value={filters.from} onChange={(e) => { setFilter('from', e.target.value); setPage(1) }} className="h-9 w-[150px]" aria-label="From date" />
          <Input type="date" value={filters.to} onChange={(e) => { setFilter('to', e.target.value); setPage(1) }} className="h-9 w-[150px]" aria-label="To date" />
          {(filters.search || filters.client || filters.project || filters.status || filters.from || filters.to) && <Button variant="ghost" size="sm" onClick={() => { reset(); setPage(1) }}>Clear filters</Button>}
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
                <div>
                  <p className="text-xs font-semibold">{String(row.number ?? row.id)}</p>
                  <p className="text-[11px] text-muted-foreground">{displayName(row.client)} · {formatDate(row.issueDate)}</p>
                </div>
                <StatusBadge value={String(row.status ?? 'Draft')} />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Due {formatDate(row.dueDate)}</span>
                <span className="font-semibold tabular-nums">{formatCurrency(row.total ?? row.amount ?? 0)}</span>
              </div>
            </Card>
          )}
          emptyTitle="No invoices found"
          searchPlaceholder="Search invoices..."
        />
      )}

      <InvoiceDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        initial={editing}
        loading={create.isPending || update.isPending}
        onSubmit={submit}
      />

      <Dialog open={Boolean(paymentTarget)} onOpenChange={(open) => { if (!open) setPaymentTarget(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Record payment</DialogTitle>
            <DialogDescription>{paymentTarget ? `Invoice ${String(paymentTarget.number ?? paymentTarget.id)}` : ''}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="inv-payment-amount">Amount</Label>
            <Input id="inv-payment-amount" type="number" min={0} step="1" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} placeholder="Enter amount" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPaymentTarget(null)}>Cancel</Button>
            <Button onClick={() => void doRecordPayment()} disabled={recordPayment.isPending}>Record</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete invoice?"
        destructive
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Invoice deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />

      <ConfirmationDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title="Delete selected invoices?"
        description={`${selectedIds.length} invoice(s) will be permanently removed.`}
        destructive
        confirmLabel="Delete selected"
        onConfirm={() => void doBulkDelete()}
      />
    </div>
  )
}
