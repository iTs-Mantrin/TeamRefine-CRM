import { useRef, useState } from 'react'
import { FileText, UploadCloud, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { fileSize } from '@/lib/utils'

export function FileUpload({
  value,
  onChange,
  accept,
  label = 'Choose file or drag it here',
  hint,
  disabled,
}: {
  value?: File | null
  onChange: (file: File | null) => void
  accept?: string
  label?: string
  hint?: string
  disabled?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const choose = (files: FileList | null) => onChange(files?.[0] ?? null)

  return (
    <div className="space-y-2">
      <div
        onDragOver={(event) => {
          event.preventDefault()
          if (!disabled) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          if (!disabled) choose(event.dataTransfer.files)
        }}
        className={`flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
          dragging ? 'border-primary bg-primary/5' : 'border-border bg-muted/30'
        } ${disabled ? 'opacity-50' : ''}`}
      >
        <UploadCloud className="h-6 w-6 text-muted-foreground" />
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{hint ?? 'Any file type up to 25 MB'}</p>
        <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => inputRef.current?.click()}>
          Browse files
        </Button>
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept={accept}
          disabled={disabled}
          onChange={(event) => choose(event.target.files)}
        />
      </div>
      {value && (
        <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
          <FileText className="h-4 w-4 text-primary" />
          <span className="min-w-0 flex-1 truncate">{value.name}</span>
          <span className="text-xs text-muted-foreground">{fileSize(value.size)}</span>
          <button type="button" onClick={() => onChange(null)} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  )
}
