import type { ReactNode } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EmptyState } from '@/components/shared/empty-state'
import { cn } from '@/lib/utils'
import type { Pagination } from '@/types'

export interface DataTableColumn<T> {
  key: string
  header: ReactNode
  sortable?: boolean
  className?: string
  render: (row: T) => ReactNode
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[]
  data: T[]
  loading?: boolean
  pagination?: Pagination
  page?: number
  limit?: number
  sort?: string
  order?: 'asc' | 'desc'
  search?: string
  searchPlaceholder?: string
  onSearch?: (value: string) => void
  onPageChange?: (page: number) => void
  onLimitChange?: (limit: number) => void
  onSort?: (key: string) => void
  onRowClick?: (row: T) => void
  toolbar?: ReactNode
  emptyTitle?: string
  emptyDescription?: string
  rowKey?: (row: T, index: number) => string
  selectable?: boolean
  selectedIds?: string[]
  onSelectionChange?: (ids: string[]) => void
  bulkActions?: ReactNode
  getRowId?: (row: T, index: number) => string
  mobileCards?: boolean
  mobileRender?: (row: T) => ReactNode
}

export function DataTable<T>({
  columns,
  data,
  loading,
  pagination,
  page = 1,
  limit = 10,
  sort,
  order,
  search,
  searchPlaceholder = 'Search…',
  onSearch,
  onPageChange,
  onLimitChange,
  onSort,
  onRowClick,
  toolbar,
  emptyTitle,
  emptyDescription,
  rowKey,
  selectable = false,
  selectedIds,
  onSelectionChange,
  bulkActions,
  getRowId,
  mobileCards = false,
  mobileRender,
}: DataTableProps<T>) {
  const total = pagination?.total ?? data.length
  const pages = pagination?.pages ?? Math.max(1, Math.ceil(total / limit))
  const selected = selectedIds ?? []
  const selectedSet = new Set(selected)
  const idFor = (row: T, index: number) => getRowId?.(row, index) ?? rowKey?.(row, index) ?? String(index)
  const pageIds = data.map(idFor)
  const selectedOnPage = pageIds.filter((id) => selectedSet.has(id))
  const allOnPageSelected = pageIds.length > 0 && selectedOnPage.length === pageIds.length
  const someOnPageSelected = selectedOnPage.length > 0 && !allOnPageSelected
  const colSpan = columns.length + (selectable ? 1 : 0)
  const showBulk = selectable && selected.length > 0
  const showMobile = mobileCards && Boolean(mobileRender)

  const toggleAll = (checked: boolean | 'indeterminate') => {
    if (!onSelectionChange) return
    if (checked === true) {
      onSelectionChange(Array.from(new Set([...selected, ...pageIds])))
      return
    }
    const pageSet = new Set(pageIds)
    onSelectionChange(selected.filter((id) => !pageSet.has(id)))
  }

  const toggleRow = (id: string, checked: boolean | 'indeterminate') => {
    if (!onSelectionChange) return
    if (checked === true) {
      onSelectionChange(Array.from(new Set([...selected, id])))
      return
    }
    onSelectionChange(selected.filter((current) => current !== id))
  }

  return (
    <div className="space-y-4">
      {showBulk && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2">
          <span className="text-xs font-medium">{selected.length} selected</span>
          {bulkActions && <div className="flex flex-wrap items-center gap-2">{bulkActions}</div>}
        </div>
      )}

      {(onSearch || toolbar) && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            {onSearch && (
              <div className="relative w-full sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search ?? ''}
                  onChange={(event) => onSearch(event.target.value)}
                  placeholder={searchPlaceholder}
                  className="pl-9"
                />
              </div>
            )}
            {toolbar}
          </div>
        </div>
      )}

      {showMobile && (
        <div className="space-y-3 md:hidden">
          {loading ? (
            Array.from({ length: Math.min(limit, 8) }).map((_, index) => (
              <Skeleton key={index} className="h-20 w-full rounded-xl" />
            ))
          ) : data.length === 0 ? (
            <EmptyState title={emptyTitle} description={emptyDescription} />
          ) : (
            data.map((row, index) => {
              const id = idFor(row, index)
              return (
                <div
                  key={id}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn('flex items-start gap-3', onRowClick && 'cursor-pointer', selectedSet.has(id) && 'bg-primary/5')}
                >
                  {selectable && (
                    <Checkbox
                      className="mt-3"
                      aria-label={`Select row ${index + 1}`}
                      checked={selectedSet.has(id)}
                      disabled={!onSelectionChange}
                      onCheckedChange={(checked) => toggleRow(id, checked)}
                      onClick={(event) => event.stopPropagation()}
                    />
                  )}
                  <div className="min-w-0 flex-1">{mobileRender?.(row)}</div>
                </div>
              )
            })
          )}
        </div>
      )}

      <div className={cn('overflow-hidden rounded-xl border bg-card shadow-card', showMobile && 'hidden md:block')}>
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow className="hover:bg-transparent">
              {selectable && (
                <TableHead className="w-10 pr-0">
                  <Checkbox
                    aria-label="Select all rows on this page"
                    checked={allOnPageSelected ? true : someOnPageSelected ? 'indeterminate' : false}
                    disabled={!onSelectionChange || pageIds.length === 0}
                    onCheckedChange={toggleAll}
                  />
                </TableHead>
              )}
              {columns.map((column) => (
                <TableHead key={column.key} className={column.className}>
                  {column.sortable && onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort(column.key)}
                      className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
                    >
                      {column.header}
                      {sort === column.key ? (
                        <ChevronDown className={cn('h-3.5 w-3.5', order === 'asc' && 'rotate-180')} />
                      ) : (
                        <ChevronsUpDown className="h-3.5 w-3.5 opacity-40" />
                      )}
                    </button>
                  ) : (
                    column.header
                  )}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: Math.min(limit, 8) }).map((_, index) => (
                <TableRow key={index} className="hover:bg-transparent">
                  {selectable && (
                    <TableCell className="pr-0"><Skeleton className="h-4 w-4" /></TableCell>
                  )}
                  {columns.map((column) => (
                    <TableCell key={column.key}><Skeleton className="h-4 w-full max-w-[160px]" /></TableCell>
                  ))}
                </TableRow>
              ))
            ) : data.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={colSpan} className="p-0">
                  <EmptyState title={emptyTitle} description={emptyDescription} />
                </TableCell>
              </TableRow>
            ) : (
              data.map((row, index) => {
                const id = idFor(row, index)
                return (
                  <TableRow
                    key={id}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={cn(onRowClick && 'cursor-pointer', selectedSet.has(id) && 'bg-primary/5')}
                  >
                    {selectable && (
                      <TableCell className="pr-0" onClick={(event) => event.stopPropagation()}>
                        <Checkbox
                          aria-label={`Select row ${index + 1}`}
                          checked={selectedSet.has(id)}
                          disabled={!onSelectionChange}
                          onCheckedChange={(checked) => toggleRow(id, checked)}
                        />
                      </TableCell>
                    )}
                    {columns.map((column) => (
                      <TableCell key={column.key} className={column.className}>
                        {column.render(row)}
                      </TableCell>
                    ))}
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      {(pagination || onPageChange) && (
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>
              {total === 0 ? '0 results' : `Showing ${(page - 1) * limit + 1}–${Math.min(page * limit, total)} of ${total}`}
            </span>
            {onLimitChange && (
              <Select value={String(limit)} onValueChange={(value) => onLimitChange(Number(value))}>
                <SelectTrigger className="h-8 w-[70px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {[10, 20, 50, 100].map((value) => (
                    <SelectItem key={value} value={String(value)}>{value}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="hidden font-normal sm:inline-flex">
              Page {page} of {pages}
            </Badge>
            <Button variant="outline" size="icon-sm" disabled={page <= 1} onClick={() => onPageChange?.(page - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="icon-sm" disabled={page >= pages} onClick={() => onPageChange?.(page + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
