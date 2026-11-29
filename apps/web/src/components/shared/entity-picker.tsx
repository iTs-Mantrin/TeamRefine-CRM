import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronsUpDown, Loader2, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { api } from '@/lib/api'
import { asArray, displayName } from '@/lib/utils'
import type { DataRecord } from '@/types'

export interface EntityPickerProps {
  endpoint: string
  value?: string | null
  onChange: (value: string) => void
  placeholder?: string
  labelKey?: string
  valueKey?: string
  disabled?: boolean
  filters?: Record<string, unknown>
}

const LABEL_KEYS = ['displayName', 'name', 'fullName', 'title', 'company']

function labelFrom(value: unknown): string {
  if (value == null || value === '') return ''
  if (typeof value === 'object') return displayName(value, '')
  return String(value)
}

function optionLabel(record: DataRecord, labelKey?: string): string {
  if (labelKey) {
    const preferred = labelFrom(record[labelKey])
    if (preferred) return preferred
  }
  for (const key of LABEL_KEYS) {
    const candidate = labelFrom(record[key])
    if (candidate) return candidate
  }
  return ''
}

function optionValue(record: DataRecord, valueKey?: string): string | undefined {
  const raw = record[valueKey ?? 'id']
  if (raw == null || raw === '') return undefined
  if (typeof raw === 'object') {
    const nested = (raw as DataRecord).id ?? (raw as DataRecord)._id
    return nested == null ? undefined : String(nested)
  }
  return String(raw)
}

export function EntityPicker({
  endpoint,
  value,
  onChange,
  placeholder = 'Select…',
  labelKey,
  valueKey,
  disabled = false,
  filters,
}: EntityPickerProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const query = useQuery<DataRecord>({
    queryKey: [endpoint, 'entity-picker', filters ?? {}],
    queryFn: () => api.get<DataRecord>(endpoint, filters),
    enabled: Boolean(endpoint),
  })

  const records = asArray<DataRecord>(query.data?.data ?? query.data)
  const selected = records.find((record) => optionValue(record, valueKey) === value)
  const selectedLabel = selected
    ? optionLabel(selected, labelKey) || String(value ?? '')
    : value
      ? String(value)
      : ''

  const term = search.trim().toLowerCase()
  const options = (term ? records.filter((record) => optionLabel(record, labelKey).toLowerCase().includes(term)) : records)
    .filter((record) => optionValue(record, valueKey) !== undefined)
    .map((record) => ({
      id: optionValue(record, valueKey) as string,
      label: optionLabel(record, labelKey) || optionValue(record, valueKey) as string,
    }))

  const choose = (id: string) => {
    onChange(id)
    setSearch('')
    setOpen(false)
  }

  return (
    <div className="relative" onClick={(event) => event.stopPropagation()}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className="w-full justify-between font-normal"
          >
            <span className={selectedLabel ? 'truncate' : 'truncate text-muted-foreground'}>
              {selectedLabel || placeholder}
            </span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        {value && !disabled && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Clear selection"
            title="Clear selection"
            className="absolute right-8 top-1/2 h-6 w-6 -translate-y-1/2"
            onClick={() => onChange('')}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        )}
        <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0" onClick={(event) => event.stopPropagation()}>
          <div className="flex items-center border-b px-3">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search…"
              className="h-9 border-0 px-2 shadow-none focus-visible:ring-0"
            />
          </div>
          <div className="max-h-60 overflow-y-auto p-1">
            {query.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading…
              </div>
            ) : options.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">No results found</p>
            ) : (
              options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => choose(option.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  <span className="truncate">{option.label}</span>
                  {option.id === value && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
                </button>
              ))
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
