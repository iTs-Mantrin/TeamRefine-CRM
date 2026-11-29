import { useState, type ReactNode } from 'react'
import { BookmarkPlus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { SavedFilterView } from '@/hooks/useSavedFilters'

export interface SavedFilterBarProps<T extends Record<string, unknown>> {
  saved: SavedFilterView<T>[]
  onApply: (view: SavedFilterView<T>) => void
  onSave: (name: string) => void
  onRemove: (name: string) => void
  children?: ReactNode
  placeholder?: string
}

export function SavedFilterBar<T extends Record<string, unknown>>({
  saved,
  onApply,
  onSave,
  onRemove,
  children,
  placeholder = 'Saved views',
}: SavedFilterBarProps<T>) {
  const [selectedName, setSelectedName] = useState('')
  const activeName = saved.some((view) => view.name === selectedName) ? selectedName : ''

  const apply = (name: string) => {
    setSelectedName(name)
    const view = saved.find((item) => item.name === name)
    if (view) onApply(view)
  }

  const save = () => {
    const name = window.prompt('Name this filter view')
    if (!name?.trim()) return
    const trimmed = name.trim()
    onSave(trimmed)
    setSelectedName(trimmed)
  }

  const remove = () => {
    if (!activeName) return
    onRemove(activeName)
    setSelectedName('')
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={activeName} onValueChange={apply}>
        <SelectTrigger className="h-9 w-[160px]">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {saved.length === 0 ? (
            <SelectItem value="__none__" disabled>No saved views</SelectItem>
          ) : (
            saved.map((view) => (
              <SelectItem key={view.name} value={view.name}>{view.name}</SelectItem>
            ))
          )}
        </SelectContent>
      </Select>
      <Button type="button" variant="outline" size="sm" onClick={save}>
        <BookmarkPlus className="h-3.5 w-3.5" />
        Save
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Remove saved view"
        title="Remove saved view"
        disabled={!activeName}
        onClick={remove}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
      {children}
    </div>
  )
}
