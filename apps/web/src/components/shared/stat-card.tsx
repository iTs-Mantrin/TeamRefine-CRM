import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, type LucideIcon } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export function StatCard({
  label,
  value,
  icon,
  trend,
  trendLabel,
  tone = 'blue',
  loading,
}: {
  label: string
  value: string | number
  icon: ReactNode | LucideIcon
  trend?: number
  trendLabel?: string
  tone?: 'blue' | 'emerald' | 'amber' | 'violet' | 'rose' | 'slate'
  loading?: boolean
}) {
  const tones: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-300',
    emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300',
    amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300',
    violet: 'bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300',
    rose: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300',
    slate: 'bg-slate-100 text-slate-600 dark:bg-slate-500/10 dark:text-slate-300',
  }

  function renderIcon(): ReactNode {
    if (isValidElement(icon)) return icon
    if (typeof icon === 'function' || (typeof icon === 'object' && icon !== null && '$$typeof' in icon)) {
      return createElement(icon as LucideIcon, { className: 'h-4 w-4' }) as ReactElement
    }
    return icon as ReactNode
  }

  if (loading) {
    return (
      <Card className="p-5">
        <Skeleton className="h-9 w-9 rounded-lg" />
        <Skeleton className="mt-4 h-3 w-24" />
        <Skeleton className="mt-2 h-7 w-20" />
      </Card>
    )
  }

  return (
    <Card className="group p-5 transition-shadow hover:shadow-lg">
      <div className="flex items-start justify-between">
        <div className={cn('flex h-9 w-9 items-center justify-center rounded-lg', tones[tone])}>
          {renderIcon()}
        </div>
        {trend !== undefined && (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-medium',
              trend >= 0
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
            )}
          >
            {trend >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
            {Math.abs(trend)}%
          </span>
        )}
      </div>
      <p className="mt-4 text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      {trendLabel && <p className="mt-1 text-[11px] text-muted-foreground">{trendLabel}</p>}
    </Card>
  )
}
