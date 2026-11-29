import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Save, UserRound } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { api, assetUrl, getErrorMessage } from '@/lib/api'
import { initials } from '@/lib/utils'
import type { User } from '@/types'
import { FileUpload } from '@/components/shared/file-upload'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const MAX_PHOTO_SIZE = 2 * 1024 * 1024

export function ProfileSettingsCard() {
  const { user, setUser } = useAuth()
  const queryClient = useQueryClient()
  const [form, setForm] = useState({ name: '', email: '', phone: '', title: '' })
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | undefined>()

  useEffect(() => {
    if (!user) return
    setForm({
      name: user.name ?? '',
      email: user.email ?? '',
      phone: String(user.phone ?? ''),
      title: String(user.title ?? ''),
    })
  }, [user])

  useEffect(() => {
    if (!photo) {
      setPreview(assetUrl(user?.avatar))
      return
    }
    const url = URL.createObjectURL(photo)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo, user?.avatar])

  const save = useMutation({
    mutationFn: async () => {
      const name = form.name.trim()
      const email = form.email.trim()
      if (!name) throw new Error('Name is required')
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter a valid email address')
      if (photo && photo.size > MAX_PHOTO_SIZE) throw new Error('Profile photo must be 2 MB or smaller')

      const formData = new FormData()
      formData.append('name', name)
      formData.append('email', email)
      formData.append('phone', form.phone.trim())
      formData.append('title', form.title.trim())
      if (photo) formData.append('photo', photo)
      return api.upload<User>('/auth/me', formData, { method: 'PATCH' })
    },
    onSuccess: (updated) => {
      setUser(updated)
      setPhoto(null)
      toast.success('Profile updated')
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const setValue = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }))

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><UserRound className="h-4 w-4" /> My profile</CardTitle>
        <CardDescription>Update your personal details and profile photo shown across the workspace.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Avatar className="h-20 w-20">
            <AvatarImage src={preview} alt={form.name} />
            <AvatarFallback className="text-lg">{initials(form.name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <Label>Profile photo</Label>
            <FileUpload
              value={photo}
              onChange={setPhoto}
              accept="image/png,image/jpeg,image/webp,image/gif"
              label="Choose a profile photo"
              hint="JPG, PNG, WEBP or GIF up to 2 MB"
              disabled={save.isPending}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="profile-name">Full name</Label>
            <Input id="profile-name" value={form.name} onChange={(event) => setValue('name', event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="profile-email">Email address</Label>
            <Input id="profile-email" type="email" value={form.email} onChange={(event) => setValue('email', event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="profile-phone">Phone number</Label>
            <Input id="profile-phone" value={form.phone} onChange={(event) => setValue('phone', event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="profile-title">Job title</Label>
            <Input id="profile-title" value={form.title} onChange={(event) => setValue('title', event.target.value)} />
          </div>
        </div>

        <div className="flex justify-end">
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            <Save className="mr-1.5 h-4 w-4" /> {save.isPending ? 'Saving…' : 'Save profile'}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
