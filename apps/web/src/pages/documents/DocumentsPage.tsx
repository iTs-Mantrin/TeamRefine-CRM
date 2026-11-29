import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Download, Eye, EyeOff, Plus, Trash2, UploadCloud } from 'lucide-react'
import { VISIBILITY } from '@/types'
import type { DataRecord, DocumentRecord } from '@/types'
import { api, getErrorMessage } from '@/lib/api'
import { displayName, downloadFile, fileSize, formatDate } from '@/lib/utils'
import { useDelete, useList, useUpdate } from '@/hooks/useCrud'
import { useDebounce } from '@/hooks/useDebounce'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { FileUpload } from '@/components/shared/file-upload'
import { FilterSelect } from '@/components/shared/filter-select'
import { ActionMenu } from '@/components/shared/action-menu'
import { StatusBadge } from '@/components/shared/status-badge'
import { ErrorState } from '@/components/shared/empty-state'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

export function DocumentsPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [search, setSearch] = useState('')
  const [visibility, setVisibility] = useState('')
  const [sort, setSort] = useState('createdAt')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [uploadOpen, setUploadOpen] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [meta, setMeta] = useState<DataRecord>({ name: '', category: 'General', visibility: 'Internal' })
  const [uploading, setUploading] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<DocumentRecord | null>(null)
  const debounced = useDebounce(search)

  const list = useList<DocumentRecord>('documents', { page, limit, search: debounced, sort, order, ...(visibility ? { visibility } : {}) })
  const remove = useDelete<DataRecord>('documents')
  const update = useUpdate<DataRecord>('documents')

  const upload = async () => {
    if (!file) return
    setUploading(true)
    const formData = new FormData()
    formData.append('file', file)
    Object.entries(meta).forEach(([key, value]) => {
      if (value !== undefined && value !== '') formData.append(key, String(value))
    })
    try {
      await api.upload('/documents', formData)
      toast.success('Document uploaded')
      setUploadOpen(false)
      setFile(null)
      setMeta({ name: '', category: 'General', visibility: 'Internal' })
      void queryClient.invalidateQueries({ queryKey: ['documents'] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setUploading(false)
    }
  }

  const download = async (document: DocumentRecord) => {
    try {
      const blob = await api.getBlob(`/documents/${document.id}/download`)
      downloadFile(blob, document.fileName ?? document.name)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const columns: DataTableColumn<DocumentRecord>[] = [
    {
      key: 'name', header: 'Document', sortable: true,
      render: (item) => (
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold">{item.name}</p>
          <p className="truncate text-[11px] text-muted-foreground">{item.fileName ?? item.mimeType ?? '—'}</p>
        </div>
      ),
    },
    { key: 'category', header: 'Category', sortable: true, render: (item) => <span className="text-xs">{item.category ?? '—'}</span> },
    { key: 'project', header: 'Project', render: (item) => <span className="text-xs text-muted-foreground">{displayName(item.projectId ?? item.project)}</span> },
    { key: 'size', header: 'Size', sortable: true, render: (item) => <span className="text-xs tabular-nums text-muted-foreground">{fileSize(item.size)}</span> },
    { key: 'visibility', header: 'Visibility', sortable: true, render: (item) => <StatusBadge value={item.visibility ?? 'Internal'} dot={false} /> },
    { key: 'createdAt', header: 'Uploaded', sortable: true, render: (item) => <span className="text-xs text-muted-foreground">{formatDate(item.createdAt)}</span> },
    {
      key: 'actions', header: '', className: 'w-28',
      render: (item) => (
        <div className="flex items-center gap-1" onClick={(event) => event.stopPropagation()}>
          <Button size="icon-sm" variant="ghost" onClick={() => void download(item)}><Download className="h-3.5 w-3.5" /></Button>
          <ActionMenu
            actions={[
              {
                label: item.visibility === 'Client Visible' ? 'Make internal' : 'Share with client',
                icon: item.visibility === 'Client Visible' ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />,
                onClick: () => void update.mutateAsync({ id: String(item.id), visibility: item.visibility === 'Client Visible' ? 'Internal' : 'Client Visible' }).then(() => toast.success('Visibility updated')).catch((error) => toast.error(getErrorMessage(error))),
              },
              { label: 'Delete', destructive: true, icon: <Trash2 className="h-3.5 w-3.5" />, onClick: () => setDeleteTarget(item) },
            ]}
          />
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Documents"
        description="Store, organize and securely share project files."
        actions={<Button size="sm" onClick={() => setUploadOpen(true)}><Plus className="h-4 w-4" /> Upload document</Button>}
      />

      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect label="Visibility" value={visibility} options={VISIBILITY} onChange={(value) => { setVisibility(value); setPage(1) }} />
        {(visibility || search) && <Button variant="ghost" size="sm" onClick={() => { setVisibility(''); setSearch(''); setPage(1) }}>Clear filters</Button>}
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
          searchPlaceholder="Search documents…"
          emptyTitle="No documents found"
        />
      )}

      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload document</DialogTitle>
            <DialogDescription>Files are stored securely and downloaded through the API.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <FileUpload value={file} onChange={setFile} label="Select a document" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="doc-name">Display name</Label><Input id="doc-name" value={String(meta.name ?? '')} onChange={(event) => setMeta({ ...meta, name: event.target.value })} placeholder={file?.name ?? 'Document name'} /></div>
              <div className="space-y-1.5"><Label htmlFor="doc-category">Category</Label><Input id="doc-category" value={String(meta.category ?? '')} onChange={(event) => setMeta({ ...meta, category: event.target.value })} /></div>
              <div className="space-y-1.5"><Label htmlFor="doc-project">Project ID</Label><Input id="doc-project" value={String(meta.projectId ?? '')} onChange={(event) => setMeta({ ...meta, projectId: event.target.value })} /></div>
              <div className="space-y-1.5">
                <Label>Visibility</Label>
                <Select value={String(meta.visibility ?? 'Internal')} onValueChange={(value) => setMeta({ ...meta, visibility: value })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{VISIBILITY.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUploadOpen(false)} disabled={uploading}>Cancel</Button>
            <Button onClick={() => void upload()} disabled={!file || uploading}>
              {uploading ? 'Uploading…' : <UploadCloud className="h-4 w-4" />}
              Upload
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete document?"
        description={deleteTarget ? `${deleteTarget.name} will be permanently removed.` : ''}
        destructive
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Document deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />
    </div>
  )
}
