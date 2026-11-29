import { cn, statusClass } from '@/lib/utils'

export function StatusBadge({
  value,
  className,
  dot = true,
}: {
  value?: string | null
  className?: string
  dot?: boolean
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset',
        statusClass(value),
        className,
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />}
      {value || '—'}
    </span>
  )
}
