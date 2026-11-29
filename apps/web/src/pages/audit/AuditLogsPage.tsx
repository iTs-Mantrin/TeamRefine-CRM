import { useState } from 'react'
import { FileClock } from 'lucide-react'
import { getErrorMessage } from '@/lib/api'
import { displayName, formatDateTime } from '@/lib/utils'
import type { AuditLog } from '@/types'
import { useList } from '@/hooks/useCrud'
import { useDebounce } from '@/hooks/useDebounce'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { ErrorState } from '@/components/shared/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const ENTITIES = ['Lead', 'Client', 'Project', 'Task', 'Milestone', 'Quotation', 'Payment', 'Document', 'User', 'Settings']

export function AuditLogsPage() {
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [search, setSearch] = useState('')
  const [entity, setEntity] = useState('')
  const [sort, setSort] = useState('createdAt')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [detail, setDetail] = useState<AuditLog | null>(null)
  const debounced = useDebounce(search)

  const list = useList<AuditLog>('audit-logs', {
    page, limit, search: debounced, sort, order,
    ...(entity ? { entity } : {}),
  })

  const columns: DataTableColumn<AuditLog>[] = [
    { key: 'action', header: 'Action', sortable: true, render: (item) => <span className="text-xs font-medium">{item.action ?? 'Unknown action'}</span> },
    { key: 'entity', header: 'Entity', sortable: true, render: (item) => <Badge variant="outline">{item.entity ?? '—'}</Badge> },
    { key: 'entityId', header: 'Record', render: (item) => <span className="font-mono text-[11px] text-muted-foreground">{item.entityId ?? '—'}</span> },
    { key: 'userId', header: 'By', render: (item) => <span className="text-xs">{displayName(item.userId)}</span> },
    { key: 'ip', header: 'IP address', render: (item) => <span className="font-mono text-[11px] text-muted-foreground">{item.ip ?? '—'}</span> },
    { key: 'createdAt', header: 'When', sortable: true, render: (item) => <span className="text-xs text-muted-foreground">{formatDateTime(item.createdAt)}</span> },
    { key: 'details', header: '', className: 'w-20', render: (item) => <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={(event) => { event.stopPropagation(); setDetail(item) }}>View</Button> },
  ]

  return (
    <div className="space-y-6">
      <PageHeader title="Audit log" description="A complete history of changes made in your workspace." />

      <div className="flex flex-wrap items-center gap-2">
        <Select value={entity || '__all__'} onValueChange={(value) => { setEntity(value === '__all__' ? '' : value); setPage(1) }}>
          <SelectTrigger className="h-9 w-[170px]"><SelectValue placeholder="All entities" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All entities</SelectItem>
            {ENTITIES.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
          </SelectContent>
        </Select>
        {(entity || search) && <Button variant="ghost" size="sm" onClick={() => { setEntity(''); setSearch(''); setPage(1) }}>Clear</Button>}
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
          onRowClick={(item) => setDetail(item)}
          searchPlaceholder="Search audit log…"
          emptyTitle="No audit entries found"
        />
      )}

      <Dialog open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><FileClock className="h-4 w-4" /> Audit entry</DialogTitle></DialogHeader>
          {detail && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div><p className="text-muted-foreground">Action</p><p className="font-medium">{detail.action ?? '—'}</p></div>
                <div><p className="text-muted-foreground">Entity</p><p className="font-medium">{detail.entity ?? '—'}</p></div>
                <div><p className="text-muted-foreground">User</p><p className="font-medium">{displayName(detail.userId)}</p></div>
                <div><p className="text-muted-foreground">Time</p><p className="font-medium">{formatDateTime(detail.createdAt)}</p></div>
              </div>
              <div>
                <p className="mb-1.5 text-muted-foreground">Changes</p>
                <pre className="scrollbar-thin max-h-72 overflow-auto rounded-lg bg-muted/60 p-3 font-mono text-[11px] leading-relaxed">
                  {JSON.stringify(detail.changes ?? detail, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
