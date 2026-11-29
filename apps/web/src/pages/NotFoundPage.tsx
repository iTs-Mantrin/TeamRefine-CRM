import { Link } from 'react-router-dom'
import { ArrowLeft, Compass } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/shared/empty-state'

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="w-full max-w-md">
        <EmptyState
          icon={<Compass className="h-5 w-5" />}
          title="Page not found"
          description="The page you're looking for doesn't exist or has moved."
          action={<Button asChild><Link to="/app"><ArrowLeft className="mr-1.5 h-4 w-4" /> Back to dashboard</Link></Button>}
        />
      </Card>
    </div>
  )
}
