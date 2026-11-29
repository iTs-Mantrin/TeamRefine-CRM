import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { BellRing, RotateCcw, Save } from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_FREQUENCIES,
  NOTIFICATION_LEVELS,
  type NotificationCategory,
  type NotificationPreference,
} from '@/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'

const defaults = Object.fromEntries(
  NOTIFICATION_CATEGORIES.map((category) => [
    category,
    { inApp: 'all', email: category === 'Security' ? 'all' : 'important', frequency: 'instant' },
  ]),
) as Record<NotificationCategory, NotificationPreference>

export function NotificationPreferencesCard() {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['notification-preferences'],
    queryFn: () => api.get<{ preferences: Record<string, NotificationPreference> }>('/notifications/preferences'),
  })
  const [form, setForm] = useState<Record<string, NotificationPreference>>({})

  useEffect(() => {
    if (query.data?.preferences) setForm(query.data.preferences)
  }, [query.data])

  const save = useMutation({
    mutationFn: (preferences: Record<string, NotificationPreference>) =>
      api.put('/notifications/preferences', { preferences }),
    onSuccess: () => {
      toast.success('Notification preferences saved')
      void queryClient.invalidateQueries({ queryKey: ['notification-preferences'] })
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const update = (category: NotificationCategory, field: keyof NotificationPreference, value: string) => {
    setForm((current) => ({
      ...current,
      [category]: { ...(current[category] ?? defaults[category]), [field]: value },
    }))
  }

  return (
    <Card className="lg:col-span-2">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2"><BellRing className="h-4 w-4" /> My notification preferences</CardTitle>
          <CardDescription>Choose which events appear in the bell and which are emailed to you.</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => setForm(structuredClone(defaults))}>
            <RotateCcw className="h-4 w-4" /> Reset
          </Button>
          <Button type="button" size="sm" disabled={save.isPending} onClick={() => save.mutate(form)}>
            <Save className="h-4 w-4" /> Save preferences
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {query.isLoading ? (
          <div className="space-y-2">{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-9 w-full" />)}</div>
        ) : query.isError ? (
          <p className="text-xs text-destructive">{getErrorMessage(query.error)}</p>
        ) : (
          <div className="overflow-x-auto">
            <div className="grid min-w-[620px] grid-cols-[1fr_120px_120px_130px] gap-2 border-b px-2 pb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span>Category</span><span>In app</span><span>Email</span><span>Frequency</span>
            </div>
            {NOTIFICATION_CATEGORIES.map((category) => {
              const value = form[category] ?? defaults[category]
              return (
                <div key={category} className="grid min-w-[620px] grid-cols-[1fr_120px_120px_130px] items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-muted/50">
                  <Label className="text-xs">{category}</Label>
                  <Select value={value.inApp} onValueChange={(next) => update(category, 'inApp', next)}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>{NOTIFICATION_LEVELS.map((level) => <SelectItem key={level} value={level} className="capitalize">{level}</SelectItem>)}</SelectContent>
                  </Select>
                  <Select value={value.email} onValueChange={(next) => update(category, 'email', next)}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>{NOTIFICATION_LEVELS.map((level) => <SelectItem key={level} value={level} className="capitalize">{level}</SelectItem>)}</SelectContent>
                  </Select>
                  <Select value={value.frequency} onValueChange={(next) => update(category, 'frequency', next)}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>{NOTIFICATION_FREQUENCIES.map((frequency) => <SelectItem key={frequency} value={frequency} className="capitalize">{frequency}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              )
            })}
          </div>
        )}
        <p className="pt-2 text-[11px] text-muted-foreground">
          Security alerts always appear in the app. Set a category's email level or frequency to Off to stop its emails.
        </p>
      </CardContent>
    </Card>
  )
}
