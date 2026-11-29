import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Building2, Globe2, Mail, MapPin, Phone, Plus, Trash2 } from 'lucide-react'
import { CLIENT_STATUSES } from '@/types'
import type { Client, DataRecord } from '@/types'
import { formatDate, initials } from '@/lib/utils'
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
import { ErrorState } from '@/components/shared/empty-state'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { getErrorMessage } from '@/lib/api'

const fields: FieldDef[] = [
  { name: 'name', label: 'Client name', required: true },
  { name: 'company', label: 'Company' },
  { name: 'email', label: 'Email', type: 'email', required: true },
  { name: 'phone', label: 'Phone' },
  { name: 'status', label: 'Status', type: 'select', options: CLIENT_STATUSES },
  { name: 'gstin', label: 'GSTIN' },
  { name: 'website', label: 'Website', type: 'url' },
  { name: 'address', label: 'Address', type: 'textarea' },
  { name: 'city', label: 'City' },
  { name: 'country', label: 'Country' },
  { name: 'postalCode', label: 'Postal code' },
  { name: 'source', label: 'Source' },
  { name: 'tags', label: 'Tags (comma separated)', type: 'tags' },
  { name: 'notes', label: 'Notes', type: 'textarea' },
]

export function ClientsPage() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState('createdAt')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [editing, setEditing] = useState<DataRecord | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null)
  const debounced = useDebounce(search)

  const list = useList<Client>('clients', { page, limit, search: debounced, sort, order, ...(status ? { status } : {}) })
  const create = useCreate<DataRecord>('clients')
  const update = useUpdate<DataRecord>('clients')
  const remove = useDelete<DataRecord>('clients')

  const columns: DataTableColumn<Client>[] = [
    {
      key: 'name', header: 'Client', sortable: true,
      render: (client) => (
        <div className="flex items-center gap-3">
          <Avatar className="h-8 w-8"><AvatarFallback>{initials(client.name)}</AvatarFallback></Avatar>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold">{client.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{client.company || client.email || '—'}</p>
          </div>
        </div>
      ),
    },
    { key: 'email', header: 'Email', sortable: true, render: (client) => <span className="text-xs">{client.email || '—'}</span> },
    { key: 'phone', header: 'Phone', sortable: true, render: (client) => <span className="text-xs">{client.phone || '—'}</span> },
    { key: 'status', header: 'Status', sortable: true, render: (client) => <StatusBadge value={client.status ?? 'Active'} /> },
    { key: 'city', header: 'Location', render: (client) => <span className="text-xs text-muted-foreground">{[client.city, client.country].filter(Boolean).join(', ') || '—'}</span> },
    { key: 'createdAt', header: 'Added', sortable: true, render: (client) => <span className="text-xs text-muted-foreground">{formatDate(client.createdAt)}</span> },
    {
      key: 'actions', header: '', className: 'w-12',
      render: (client) => (
        <ActionMenu
          actions={[
            { label: 'View details', onClick: () => navigate(`/app/clients/${client.id}`) },
            { label: 'Edit client', onClick: () => { setEditing(client as DataRecord); setDialogOpen(true) } },
            { label: 'Delete', destructive: true, icon: <Trash2 className="h-3.5 w-3.5" />, onClick: () => setDeleteTarget(client) },
          ]}
        />
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clients"
        description="Manage relationships, projects and billing in one place."
        actions={<Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true) }}><Plus className="h-4 w-4" /> Add client</Button>}
      />

      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect label="Status" value={status} options={CLIENT_STATUSES} onChange={(value) => { setStatus(value); setPage(1) }} />
        {(status || search) && <Button variant="ghost" size="sm" onClick={() => { setStatus(''); setSearch(''); setPage(1) }}>Clear filters</Button>}
        <div className="ml-auto flex gap-2 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1"><Building2 className="h-3 w-3" /> Companies</span>
          <span className="flex items-center gap-1"><Mail className="h-3 w-3" /> Contacts</span>
          <span className="flex items-center gap-1"><MapPin className="h-3 w-3" /> Locations</span>
          <span className="flex items-center gap-1"><Phone className="h-3 w-3" /> Phone</span>
          <span className="flex items-center gap-1"><Globe2 className="h-3 w-3" /> Web</span>
        </div>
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
          onRowClick={(client) => navigate(`/app/clients/${client.id}`)}
          searchPlaceholder="Search clients…"
          emptyTitle="No clients found"
        />
      )}

      <EntityDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'Edit client' : 'Add a client'}
        fields={fields}
        initial={editing ? entityToForm(editing) : { status: 'Active' }}
        onSubmit={async (values) => {
          try {
            if (editing?.id) await update.mutateAsync({ id: String(editing.id), ...values })
            else await create.mutateAsync(values)
            toast.success(editing ? 'Client updated' : 'Client created')
            setDialogOpen(false)
            setEditing(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
        loading={create.isPending || update.isPending}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete client?"
        description={deleteTarget ? `${deleteTarget.name} will be removed from your workspace.` : ''}
        destructive
        confirmLabel="Delete client"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Client deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />
    </div>
  )
}
