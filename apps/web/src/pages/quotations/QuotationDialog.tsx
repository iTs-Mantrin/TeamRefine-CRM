import { useEffect, useState } from 'react'
import { Loader2, Plus, Trash2 } from 'lucide-react'
import type { DataRecord, Quotation, QuotationItem } from '@/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { formatCurrency } from '@/lib/utils'

const emptyItem = (): QuotationItem => ({ description: '', quantity: 1, rate: 0 })

export function QuotationDialog({
  open,
  onOpenChange,
  initial,
  onSubmit,
  loading,
}: {
  open: boolean
  onOpenChange: (value: boolean) => void
  initial?: Quotation | null
  onSubmit: (values: DataRecord) => void
  loading?: boolean
}) {
  const [form, setForm] = useState<DataRecord>({})
  const [items, setItems] = useState<QuotationItem[]>([emptyItem()])

  useEffect(() => {
    if (!open) return
    setForm(initial ? {
      title: initial.title ?? '',
      clientId: typeof initial.clientId === 'object' ? initial.clientId?.id : initial.clientId ?? '',
      leadId: typeof initial.leadId === 'object' ? initial.leadId?.id : initial.leadId ?? '',
      validUntil: initial.validUntil ? String(initial.validUntil).slice(0, 10) : '',
      discount: initial.discount ?? 0,
      taxRate: initial.taxRate ?? 0,
      notes: initial.notes ?? '',
    } : { title: '', clientId: '', leadId: '', validUntil: '', discount: 0, taxRate: 0, notes: '' })
    setItems(initial?.items?.length ? initial.items.map((item) => ({ ...item })) : [emptyItem()])
  }, [open, initial])

  const subtotal = items.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.rate || 0), 0)
  const discount = Number(form.discount || 0)
  const taxRate = Number(form.taxRate || 0)
  const taxable = Math.max(0, subtotal - discount)
  const tax = (taxable * taxRate) / 100
  const total = taxable + tax

  const updateItem = (index: number, key: keyof QuotationItem, value: string) => {
    setItems((current) => current.map((item, itemIndex) => (
      itemIndex === index ? { ...item, [key]: key === 'description' ? value : Number(value) } : item
    )))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial ? 'Edit quotation' : 'Create quotation'}</DialogTitle>
          <DialogDescription>Add line items and totals update automatically.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="q-title">Title</Label><Input id="q-title" value={String(form.title ?? '')} onChange={(event) => setForm({ ...form, title: event.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="q-client">Client ID</Label><Input id="q-client" value={String(form.clientId ?? '')} onChange={(event) => setForm({ ...form, clientId: event.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="q-lead">Lead ID (optional)</Label><Input id="q-lead" value={String(form.leadId ?? '')} onChange={(event) => setForm({ ...form, leadId: event.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="q-valid">Valid until</Label><Input id="q-valid" type="date" value={String(form.validUntil ?? '')} onChange={(event) => setForm({ ...form, validUntil: event.target.value })} /></div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Line items</Label>
            <Button type="button" size="sm" variant="outline" onClick={() => setItems([...items, emptyItem()])}><Plus className="mr-1 h-3.5 w-3.5" /> Add item</Button>
          </div>
          <div className="space-y-2">
            {items.map((item, index) => (
              <div key={index} className="grid gap-2 rounded-lg border p-2 sm:grid-cols-[1fr_80px_110px_100px_32px]">
                <Input value={String(item.description ?? '')} placeholder="Description" onChange={(event) => updateItem(index, 'description', event.target.value)} />
                <Input type="number" min={1} value={Number(item.quantity ?? 1)} placeholder="Qty" onChange={(event) => updateItem(index, 'quantity', event.target.value)} />
                <Input type="number" min={0} step="100" value={Number(item.rate ?? 0)} placeholder="Rate" onChange={(event) => updateItem(index, 'rate', event.target.value)} />
                <div className="flex items-center justify-end px-2 text-xs font-medium tabular-nums">{formatCurrency(Number(item.quantity ?? 0) * Number(item.rate ?? 0))}</div>
                <Button type="button" size="icon-sm" variant="ghost" disabled={items.length === 1} onClick={() => setItems(items.filter((_, itemIndex) => itemIndex !== index))}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="q-discount">Discount (₹)</Label><Input id="q-discount" type="number" min={0} value={Number(form.discount ?? 0)} onChange={(event) => setForm({ ...form, discount: event.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="q-tax">Tax rate (%)</Label><Input id="q-tax" type="number" min={0} max={100} value={Number(form.taxRate ?? 0)} onChange={(event) => setForm({ ...form, taxRate: event.target.value })} /></div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="q-notes">Notes</Label><Textarea id="q-notes" value={String(form.notes ?? '')} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></div>
        </div>

        <div className="rounded-xl bg-muted/60 p-4">
          <div className="flex justify-between text-xs"><span className="text-muted-foreground">Subtotal</span><span className="tabular-nums">{formatCurrency(subtotal)}</span></div>
          <div className="mt-1 flex justify-between text-xs"><span className="text-muted-foreground">Discount</span><span className="tabular-nums">− {formatCurrency(discount)}</span></div>
          <div className="mt-1 flex justify-between text-xs"><span className="text-muted-foreground">Tax ({taxRate}%)</span><span className="tabular-nums">{formatCurrency(tax)}</span></div>
          <div className="mt-2 flex justify-between border-t pt-2 text-sm font-semibold"><span>Total</span><span className="tabular-nums">{formatCurrency(total)}</span></div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>Cancel</Button>
          <Button
            disabled={loading}
            onClick={() => onSubmit({
              ...form,
              items: items.filter((item) => String(item.description ?? '').trim()),
              subtotal,
              discount,
              taxRate,
              tax,
              total,
            })}
          >
            {loading && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            {initial ? 'Save changes' : 'Create quotation'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
