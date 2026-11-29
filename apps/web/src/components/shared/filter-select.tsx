import { Filter } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

export function FilterSelect({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string
  value: string
  options: readonly string[]
  onChange: (value: string) => void
  className?: string
}) {
  return (
    <Select value={value || '__all__'} onValueChange={(next) => onChange(next === '__all__' ? '' : next)}>
      <SelectTrigger className={className ?? 'h-9 w-[150px]'} aria-label={label}>
        <Filter className="h-3.5 w-3.5 shrink-0 opacity-60" />
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all__">All {label.toLowerCase()}s</SelectItem>
        {options.map((option) => (
          <SelectItem key={option} value={option}>{option}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
