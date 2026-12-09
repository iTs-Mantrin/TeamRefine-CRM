import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Clipboard, Copy, Eye, Link2, Plus, RefreshCw, Trash2,
} from 'lucide-react'
import { ENQUIRY_TYPES } from '@/types'
import type { DataRecord, EnquiryLink, EnquirySubmission } from '@/types'
import { api, getErrorMessage } from '@/lib/api'
import { asArray, formatDateTime } from '@/lib/utils'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { EntityDialog, type FieldDef } from '@/components/shared/entity-dialog'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { ErrorState } from '@/components/shared/empty-state'
import { ActionMenu } from '@/components/shared/action-menu'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'

const fields: FieldDef[] = [
  { name: 'label', label: 'Link title', placeholder: 'e.g. Website enquiry form', helper: 'Shown to visitors on the public form.' },
  { name: 'enquiryTypes', label: 'Purposes', type: 'multiselect', options: ENQUIRY_TYPES, required: true, full: true, helper: 'Visitors choose one of these on the public form. Select one or more.' },
  { name: 'description', label: 'Public description', type: 'textarea', helper: 'Shown below the form title.', full: true },
  { name: 'expiresAt', label: 'Expiry date (optional)', type: 'date' },
]

export function EnquiryLinksPage() {
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<EnquiryLink | null>(null)
  const [revokeTarget, setRevokeTarget] = useState<EnquiryLink | null>(null)
  const [oneTime, setOneTime] = useState<{ url: string; token: string } | null>(null)
  const [submissionsFor, setSubmissionsFor] = useState<EnquiryLink | null>(null)

  const linksQuery = useQuery({
    queryKey: ['enquiry-links'],
    queryFn: () => api.get<EnquiryLink[]>('/enquiry-links'),
  })
  const links = asArray<EnquiryLink>(linksQuery.data)

  const submissionsQuery = useQuery({
    queryKey: ['enquiry-links', submissionsFor?.id, 'submissions'],
    queryFn: () => api.get<EnquirySubmission[]>(`/enquiry-links/${submissionsFor?.id}/submissions`),
    enabled: Boolean(submissionsFor?.id),
  })

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['enquiry-links'] })

  const createLink = useMutation({
    mutationFn: (values: DataRecord) => api.post<{ link: EnquiryLink; token: string; url: string }>('/enquiry-links', values),
    onSuccess: (result) => {
      setCreateOpen(false)
      setOneTime({ url: String(result.url), token: String(result.token) })
      toast.success('Enquiry link created — copy it now')
      refresh()
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const updateLink = useMutation({
    mutationFn: ({ id, ...values }: DataRecord) => api.put(`/enquiry-links/${String(id)}`, values),
    onSuccess: () => { toast.success('Enquiry link updated'); setEditing(null); refresh() },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const regenerateLink = useMutation({
    mutationFn: (id: string) => api.post<{ token: string; url: string }>(`/enquiry-links/${id}/regenerate`, {}),
    onSuccess: (result) => {
      setOneTime({ url: String(result.url), token: String(result.token) })
      toast.success('Link regenerated — the old link no longer works')
      refresh()
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const revokeLink = useMutation({
    mutationFn: (id: string) => api.delete(`/enquiry-links/${id}`),
    onSuccess: () => { toast.success('Enquiry link revoked'); setRevokeTarget(null); refresh() },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const copy = (value: string, label: string) => {
    void navigator.clipboard.writeText(value).then(() => toast.success(`${label} copied`)).catch(() => toast.error('Could not copy'))
  }

  const columns: DataTableColumn<EnquiryLink>[] = [
    {
      key: 'label',
      header: 'Link',
      render: (row) => (
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-muted-foreground" />
          <div>
            <p className="text-sm font-medium">{row.label || 'Untitled link'}</p>
            <p className="text-[11px] text-muted-foreground">{row.enquiryType || (row.enquiryTypes?.length ? row.enquiryTypes.join(', ') : 'General enquiry')}</p>
            <p className="font-mono text-[11px] text-muted-foreground">/{String(row.id ?? '').slice(0, 8)}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'url',
      header: 'Public URL',
      render: () => (
        <span className="text-xs text-muted-foreground">Hidden after creation — regenerate to get a new URL</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        const expired = Boolean(row.expiresAt && new Date(row.expiresAt).getTime() <= Date.now())
        const active = row.isActive !== false && !expired
        return <Badge variant={active ? 'default' : 'secondary'}>{active ? 'Active' : expired ? 'Expired' : 'Revoked'}</Badge>
      },
    },
    {
      key: 'submissionCount',
      header: 'Submissions',
      render: (row) => <span className="text-sm">{Number(row.submissionCount ?? 0)}</span>,
    },
    {
      key: 'expiresAt',
      header: 'Expires',
      render: (row) => <span className="text-xs text-muted-foreground">{row.expiresAt ? formatDateTime(row.expiresAt) : 'Never'}</span>,
    },
    {
      key: 'createdAt',
      header: 'Created',
      render: (row) => <span className="text-xs text-muted-foreground">{formatDateTime(row.createdAt)}</span>,
    },
    {
      key: 'actions',
      header: '',
      render: (row) => (
        <ActionMenu
          actions={[
            { label: 'View submissions', icon: <Eye className="h-3.5 w-3.5" />, onClick: () => setSubmissionsFor(row) },
            {
              label: row.isActive === false ? 'Enable link' : 'Disable link',
              icon: <Link2 className="h-3.5 w-3.5" />,
              onClick: () => updateLink.mutate({ id: row.id, isActive: row.isActive === false }),
            },
            { label: 'Edit details', icon: <Link2 className="h-3.5 w-3.5" />, onClick: () => setEditing(row) },
            { label: 'Regenerate token', icon: <RefreshCw className="h-3.5 w-3.5" />, onClick: () => regenerateLink.mutate(String(row.id)) },
            { label: 'Remove link', icon: <Trash2 className="h-3.5 w-3.5" />, destructive: true, onClick: () => setRevokeTarget(row) },
          ]}
        />
      ),
    },
  ]

  const activeCount = links.filter((link) => link.isActive !== false && !link.expiresAt).length
  const totalSubmissions = links.reduce((sum, link) => sum + Number(link.submissionCount ?? 0), 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Enquiry Links"
        description="Create shareable forms that capture enquiries as leads. Visitors verify email and phone with OTP before submitting."
        actions={
          <Button onClick={() => setCreateOpen(true)}><Plus className="mr-1.5 h-4 w-4" /> New link</Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4"><p className="text-xs text-muted-foreground">Total links</p><p className="mt-1 text-2xl font-semibold">{links.length}</p></Card>
        <Card className="p-4"><p className="text-xs text-muted-foreground">Active without expiry</p><p className="mt-1 text-2xl font-semibold">{activeCount}</p></Card>
        <Card className="p-4"><p className="text-xs text-muted-foreground">Enquiries received</p><p className="mt-1 text-2xl font-semibold">{totalSubmissions}</p></Card>
      </div>

      {linksQuery.isError ? (
        <Card><ErrorState message={getErrorMessage(linksQuery.error)} onRetry={() => void linksQuery.refetch()} /></Card>
      ) : (
        <Card className="p-4">
          <DataTable
            columns={columns}
            data={links}
            loading={linksQuery.isLoading}
            emptyTitle="No enquiry links yet"
            emptyDescription="Generate a link, share it with a client, and new enquiries will appear in your Leads dashboard."
            rowKey={(row) => String(row.id)}
          />
        </Card>
      )}

      <EntityDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Create enquiry link"
        description="A unique public URL will be generated and shown once."
        fields={fields}
        submitLabel="Generate link"
        loading={createLink.isPending}
        onSubmit={async (values) => {
          await createLink.mutateAsync({
            label: values.label || undefined,
            description: values.description || undefined,
            enquiryTypes: Array.isArray(values.enquiryTypes) ? values.enquiryTypes : [],
            expiresAt: values.expiresAt || undefined,
          })
        }}
      />

      <EntityDialog
        open={Boolean(editing)}
        onOpenChange={(open) => !open && setEditing(null)}
        title="Edit enquiry link"
        fields={fields}
        initial={{
          label: editing?.label ?? '',
          description: editing?.description ?? '',
          enquiryTypes: editing?.enquiryTypes?.length ? editing.enquiryTypes : editing?.enquiryType ? [editing.enquiryType] : [],
          expiresAt: editing?.expiresAt ? new Date(editing.expiresAt).toISOString().slice(0, 10) : '',
        }}
        loading={updateLink.isPending}
        onSubmit={async (values) => {
          await updateLink.mutateAsync({
            id: editing?.id,
            label: values.label || undefined,
            description: values.description || null,
            enquiryType: null,
            enquiryTypes: Array.isArray(values.enquiryTypes) ? values.enquiryTypes : [],
            expiresAt: values.expiresAt || null,
          })
        }}
      />

      <ConfirmationDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        title="Remove this link?"
        description={`${revokeTarget?.label || 'This link'} will stop accepting enquiries immediately. Existing leads stay in your dashboard.`}
        confirmLabel="Remove link"
        destructive
        loading={revokeLink.isPending}
        onConfirm={() => revokeTarget && revokeLink.mutate(String(revokeTarget.id))}
      />

      <Dialog open={Boolean(oneTime)} onOpenChange={(open) => !open && setOneTime(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Copy your enquiry link</DialogTitle>
            <DialogDescription>This is shown only once. Store it somewhere safe before closing.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Public URL</Label>
              <div className="flex gap-2">
                <Input readOnly value={oneTime?.url ?? ''} />
                <Button size="icon" variant="outline" onClick={() => copy(oneTime?.url ?? '', 'Link')}><Copy className="h-4 w-4" /></Button>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Token</Label>
              <div className="flex gap-2">
                <Input readOnly value={oneTime?.token ?? ''} className="font-mono text-xs" />
                <Button size="icon" variant="outline" onClick={() => copy(oneTime?.token ?? '', 'Token')}><Clipboard className="h-4 w-4" /></Button>
              </div>
            </div>
          </div>
          <DialogFooter><Button onClick={() => setOneTime(null)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(submissionsFor)} onOpenChange={(open) => !open && setSubmissionsFor(null)}>
        <DialogContent className="max-h-[85vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Submissions for {submissionsFor?.label || 'this link'}</DialogTitle>
            <DialogDescription>
              {submissionsFor?.description || `${submissionsFor?.enquiryType || submissionsFor?.enquiryTypes?.join(', ') || 'Enquiry'} form submissions. Each submission is also available as a lead in your Leads dashboard.`}
            </DialogDescription>
          </DialogHeader>
          {submissionsQuery.isLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading submissions…</p>
          ) : asArray<EnquirySubmission>(submissionsQuery.data).length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No submissions yet.</p>
          ) : (
            <Table>
              <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Type</TableHead><TableHead>Contact</TableHead><TableHead>Received</TableHead></TableRow></TableHeader>
              <TableBody>
                {asArray<EnquirySubmission>(submissionsQuery.data).map((submission) => (
                  <TableRow key={String(submission.id)}>
                    <TableCell className="text-sm font-medium">{submission.fullName}</TableCell>
                    <TableCell><Badge variant="outline">{submission.enquiryType}</Badge></TableCell>
                    <TableCell className="text-xs text-muted-foreground">{submission.email}<br />{submission.phone}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{formatDateTime(submission.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
