import { useState } from 'react'
import { toast } from 'sonner'
import { Plus, Trash2 } from 'lucide-react'
import type { DataRecord, ProjectUpdate } from '@/types'
import { getErrorMessage } from '@/lib/api'
import { displayName, formatRelative, percent } from '@/lib/utils'
import { useCreate, useDelete, useList, useUpdate } from '@/hooks/useCrud'
import { useDebounce } from '@/hooks/useDebounce'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { EntityDialog, type FieldDef } from '@/components/shared/entity-dialog'
import { entityToForm } from '@/components/shared/form-utils'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { ActionMenu } from '@/components/shared/action-menu'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { ErrorState } from '@/components/shared/empty-state'

const fields: FieldDef[] = [
  { name: 'title', label: 'Title', required: true },
  { name: 'projectId', label: 'Project ID', required: true },
  { name: 'content', label: 'Update', type: 'textarea', required: true },
  { name: 'progress', label: 'Progress %', type: 'number' },
  { name: 'visibleToClient', label: 'Visible to client', type: 'boolean' },
]

export function UpdatesPage() {
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('createdAt')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [editing, setEditing] = useState<DataRecord | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<ProjectUpdate | null>(null)
  const debounced = useDebounce(search)

  const list = useList<ProjectUpdate>('updates', { page, limit, search: debounced, sort, order })
  const create = useCreate<DataRecord>('updates')
  const update = useUpdate<DataRecord>('updates')
  const remove = useDelete<DataRecord>('updates')

  const columns: DataTableColumn<ProjectUpdate>[] = [
    { key: 'title', header: 'Update', sortable: true, render: (item) => <p className="text-xs font-semibold">{item.title ?? 'Update'}</p> },
    { key: 'project', header: 'Project', render: (item) => <span className="text-xs text-muted-foreground">{displayName(item.projectId ?? item.project)}</span> },
    {
      key: 'content', header: 'Message',
      render: (item) => <p className="line-clamp-2 max-w-md text-xs text-muted-foreground">{String(item.content ?? item.message ?? '')}</p>,
    },
    {
      key: 'progress', header: 'Progress', sortable: true,
      render: (item) => (
        <div className="flex items-center gap-2">
          <Progress value={percent(item.progress)} className="h-1.5 w-14" />
          <span className="text-[11px] tabular-nums text-muted-foreground">{percent(item.progress)}%</span>
        </div>
      ),
    },
    { key: 'visibility', header: 'Visibility', render: (item) => <Badge variant={item.visibleToClient ? 'default' : 'secondary'}>{item.visibleToClient ? 'Client visible' : 'Internal'}</Badge> },
    { key: 'createdAt', header: 'Posted', sortable: true, render: (item) => <span className="text-xs text-muted-foreground">{formatRelative(item.createdAt)}</span> },
    {
      key: 'actions', header: '', className: 'w-12',
      render: (item) => (
        <ActionMenu
          actions={[
            { label: 'Edit', onClick: () => { setEditing(item as DataRecord); setDialogOpen(true) } },
            { label: item.visibleToClient ? 'Make internal' : 'Share with client', onClick: () => void update.mutateAsync({ id: String(item.id), visibleToClient: !item.visibleToClient }).then(() => toast.success('Visibility updated')).catch((error) => toast.error(getErrorMessage(error))) },
            { label: 'Delete', destructive: true, icon: <Trash2 className="h-3.5 w-3.5" />, onClick: () => setDeleteTarget(item) },
          ]}
        />
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Project updates"
        description="A timeline of progress shared with your team and clients."
        actions={<Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true) }}><Plus className="h-4 w-4" /> Post update</Button>}
      />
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
          searchPlaceholder="Search updates…"
          emptyTitle="No updates posted"
        />
      )}

      <EntityDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'Edit update' : 'Post an update'}
        fields={fields}
        initial={editing ? entityToForm(editing) : { visibleToClient: false }}
        onSubmit={async (values) => {
          try {
            if (editing?.id) await update.mutateAsync({ id: String(editing.id), ...values })
            else await create.mutateAsync(values)
            toast.success(editing ? 'Update saved' : 'Update posted')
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
        title="Delete update?"
        destructive
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Update deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />
    </div>
  )
}
