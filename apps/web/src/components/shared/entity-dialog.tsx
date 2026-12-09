import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import type { DataRecord } from '@/types'
import { cn } from '@/lib/utils'
import { EntityPicker } from '@/components/shared/entity-picker'

export interface FieldDef {
  name: string
  label: string
  type?: 'text' | 'email' | 'number' | 'date' | 'datetime-local' | 'textarea' | 'select' | 'multiselect' | 'boolean' | 'tags' | 'password' | 'url' | 'entity'
  options?: readonly string[] | { label: string; value: string }[]
  placeholder?: string
  required?: boolean
  full?: boolean
  step?: string
  helper?: string
  disabled?: boolean
  entityEndpoint?: string
  entityFilters?: Record<string, unknown>
  entityLabelKey?: string
}

function optionList(options: FieldDef['options']): { label: string; value: string }[] {
  if (!options) return []
  return options.map((option) => (typeof option === 'string' ? { label: option, value: option } : option))
}

export function EntityDialog({
  open,
  onOpenChange,
  title,
  description,
  fields,
  initial,
  onSubmit,
  submitLabel = 'Save',
  loading = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  fields: FieldDef[]
  initial?: DataRecord | null
  onSubmit: (values: DataRecord) => void | Promise<void>
  submitLabel?: string
  loading?: boolean
}) {
  const [values, setValues] = useState<DataRecord>({})
  const signature = useMemo(() => JSON.stringify(initial ?? {}), [initial])

  useEffect(() => {
    if (open) setValues(JSON.parse(signature) as DataRecord)
  }, [open, signature])

  const setValue = (name: string, value: unknown) => setValues((current) => ({ ...current, [name]: value }))

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const payload: DataRecord = {}
    fields.forEach((field) => {
      const raw = values[field.name]
      if (field.type === 'entity') {
        const relation = typeof raw === 'string' ? raw.trim() : ''
        if (relation) payload[field.name] = relation
      } else if (field.type === 'number') {
        payload[field.name] = raw === '' || raw === undefined || raw === null ? undefined : Number(raw)
      } else if (field.type === 'boolean') {
        payload[field.name] = Boolean(raw)
      } else if (field.type === 'tags') {
        payload[field.name] = Array.isArray(raw)
          ? raw
          : String(raw ?? '')
              .split(',')
              .map((item) => item.trim())
              .filter(Boolean)
      } else if (field.type === 'multiselect') {
        payload[field.name] = Array.isArray(raw) ? raw : []
      } else if (raw !== undefined) {
        payload[field.name] = raw
      }
    })
    void onSubmit(payload)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => {
              const value = values[field.name]
              const isFull = field.full || field.type === 'textarea' || field.type === 'tags' || field.type === 'multiselect'
              return (
                <div key={field.name} className={cn('space-y-1.5', isFull && 'sm:col-span-2')}>
                  {field.type === 'boolean' ? (
                    <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                      <Label htmlFor={field.name}>{field.label}</Label>
                      <Switch
                        id={field.name}
                        checked={Boolean(value)}
                        disabled={field.disabled}
                        onCheckedChange={(checked) => setValue(field.name, checked)}
                      />
                    </div>
                  ) : (
                    <>
                      <Label htmlFor={field.name}>
                        {field.label}{field.required && <span className="ml-0.5 text-destructive">*</span>}
                      </Label>
                      {field.type === 'multiselect' ? (
                        <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
                          {optionList(field.options).map((option) => {
                            const selected = Array.isArray(value) && (value as string[]).includes(option.value)
                            return (
                              <label key={option.value} className="flex items-center gap-2 text-sm">
                                <Checkbox
                                  checked={selected}
                                  disabled={field.disabled}
                                  onCheckedChange={(checked) => {
                                    const current = Array.isArray(value) ? [...(value as string[])] : []
                                    const next = checked
                                      ? Array.from(new Set([...current, option.value]))
                                      : current.filter((item) => item !== option.value)
                                    setValue(field.name, next)
                                  }}
                                />
                                <span>{option.label}</span>
                              </label>
                            )
                          })}
                        </div>
                      ) : field.type === 'entity' && field.entityEndpoint ? (
                        <EntityPicker
                          endpoint={field.entityEndpoint}
                          value={value == null ? null : String(value)}
                          onChange={(selected) => setValue(field.name, selected)}
                          placeholder={field.placeholder ?? `Select ${field.label.toLowerCase()}`}
                          labelKey={field.entityLabelKey}
                          filters={field.entityFilters}
                          disabled={field.disabled}
                        />
                      ) : field.type === 'select' ? (
                        <Select
                          value={value == null ? undefined : String(value)}
                          disabled={field.disabled}
                          onValueChange={(selected) => setValue(field.name, selected)}
                        >
                          <SelectTrigger id={field.name}><SelectValue placeholder={`Select ${field.label.toLowerCase()}`} /></SelectTrigger>
                          <SelectContent>
                            {optionList(field.options).map((option) => (
                              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : field.type === 'textarea' ? (
                        <Textarea
                          id={field.name}
                          value={String(value ?? '')}
                          placeholder={field.placeholder}
                          disabled={field.disabled}
                          required={field.required}
                          onChange={(event) => setValue(field.name, event.target.value)}
                        />
                      ) : (
                        <Input
                          id={field.name}
                          type={field.type ?? 'text'}
                          value={value == null ? '' : String(value)}
                          placeholder={field.placeholder}
                          disabled={field.disabled}
                          required={field.required}
                          step={field.step}
                          onChange={(event) => setValue(field.name, event.target.value)}
                        />
                      )}
                      {field.helper && <p className="text-[11px] text-muted-foreground">{field.helper}</p>}
                    </>
                  )}
                </div>
              )
            })}
          </div>
          <DialogFooter className="border-t pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>Cancel</Button>
            <Button type="submit" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
