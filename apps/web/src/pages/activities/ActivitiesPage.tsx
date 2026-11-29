import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Filter, Plus, Trash2 } from 'lucide-react'
import { ACTIVITY_TYPES } from '@/types'
import type { Activity, DataRecord } from '@/types'
import { getErrorMessage } from '@/lib/api'
import { displayName, formatDateTime } from '@/lib/utils'
import { useCreate, useDelete, useList } from '@/hooks/useCrud'
import { useDebounce } from '@/hooks/useDebounce'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { EntityDialog, type FieldDef } from '@/components/shared/entity-dialog'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { ActionMenu } from '@/components/shared/action-menu'
import { StatusBadge } from '@/components/shared/status-badge'
import { ErrorState } from '@/components/shared/empty-state'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const fields: FieldDef[] = [
  { name: 'summary', label: 'Summary', required: true },
  { name: 'type', label: 'Type', type: 'select', options: ACTIVITY_TYPES },
  { name: 'outcome', label: 'Outcome', type: 'textarea' },
  { name: 'nextAction', label: 'Next action' },
  { name: 'lead', label: 'Lead ID' },
  { name: 'client', label: 'Client ID' },
  { name: 'project', label: 'Project ID' },
]

export function ActivitiesPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [search, setSearch] = useState('')
  const [type, setType] = useState('')
  const [sort, setSort] = useState('createdAt')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Activity | null>(null)
  const debounced = useDebounce(search)

  const list = useList<Activity>('activities', { page, limit, search: debounced, sort, order, ...(type ? { type } : {}) })
  const create = useCreate<DataRecord>('activities')
  const remove = useDelete<DataRecord>('activities')

  const columns: DataTableColumn<Activity>[] = [
    {
      key: 'type', header: 'Type', sortable: true,
      render: (item) => <StatusBadge value={item.type ?? 'Note'} dot={false} />,
    },
    {
      key: 'summary', header: 'Activity', sortable: true,
      render: (item) => (
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold">{item.summary ?? 'Activity'}</p>
          <p className="truncate text-[11px] text-muted-foreground">
            {item.fromStatus && item.toStatus ? `${item.fromStatus} → ${item.toStatus}` : item.outcome ?? item.nextAction ?? ''}
          </p>
        </div>
      ),
    },
    {
      key: 'entity', header: 'Related to',
      render: (item) => <span className="text-xs text-muted-foreground">{displayName(item.lead ?? item.client ?? item.project)}</span>,
    },
    { key: 'performedBy', header: 'By', render: (item) => <span className="text-xs">{displayName(item.performedBy)}</span> },
    { key: 'createdAt', header: 'When', sortable: true, render: (item) => <span className="text-xs text-muted-foreground">{formatDateTime(item.date ?? item.createdAt)}</span> },
    {
      key: 'actions', header: '', className: 'w-12',
      render: (item) => (
        <ActionMenu actions={[{ label: 'Delete', destructive: true, icon: <Trash2 className="h-3.5 w-3.5" />, onClick: () => setDeleteTarget(item) }]} />
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity log"
        description="Every interaction across leads, clients and projects."
        actions={<Button size="sm" onClick={() => setDialogOpen(true)}><Plus className="h-4 w-4" /> Log activity</Button>}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 rounded-lg border bg-card px-3">
          <Filter className="h-3.5 w-3.5 text-muted-foreground" />
          <Select value={type || '__all__'} onValueChange={(value) => { setType(value === '__all__' ? '' : value); setPage(1) }}>
            <SelectTrigger className="h-9 w-[150px] border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"><SelectValue placeholder="All types" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All types</SelectItem>
              {ACTIVITY_TYPES.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Search activity…" className="w-full sm:max-w-xs" />
        {(type || search) && <Button variant="ghost" size="sm" onClick={() => { setType(''); setSearch(''); setPage(1) }}>Clear</Button>}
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
          searchPlaceholder="Search activity…"
          emptyTitle="No activity recorded"
        />
      )}

      <EntityDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Log an activity"
        fields={fields}
        initial={{ type: 'Note' }}
        submitLabel="Log activity"
        onSubmit={async (values) => {
          try {
            await create.mutateAsync(values)
            toast.success('Activity logged')
            setDialogOpen(false)
            void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
        loading={create.isPending}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete activity?"
        destructive
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Activity deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />
    </div>
  )
}
