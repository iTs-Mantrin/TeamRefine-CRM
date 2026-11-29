import type { ReactNode } from 'react'
import { Boxes, CheckCircle2, Moon, Sun } from 'lucide-react'
import { useTheme } from '@/context/ThemeContext'
import { Button } from '@/components/ui/button'

export function AuthShell({ children, title, subtitle }: { children: ReactNode; title: string; subtitle: string }) {
  const { resolvedTheme, toggleTheme } = useTheme()

  return (
    <div className="relative flex min-h-screen">
      <div className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-navy-950 p-12 text-white lg:flex">
        <div className="absolute inset-0 bg-grid opacity-[0.06]" />
        <div className="absolute -left-32 top-1/3 h-96 w-96 rounded-full bg-blue-600/20 blur-3xl" />
        <div className="absolute -right-20 bottom-0 h-80 w-80 rounded-full bg-indigo-500/10 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-400 to-blue-600 shadow-lg shadow-blue-900/50">
            <Boxes className="h-5 w-5" />
          </div>
          <div>
            <p className="font-semibold tracking-tight">TeamRefine</p>
            <p className="text-[11px] uppercase tracking-widest text-slate-400">CRM & Client Portal</p>
          </div>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight">{title}</h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-400">{subtitle}</p>
          <div className="mt-8 space-y-3">
            {['One workspace for sales, delivery and finance', 'Real-time project visibility for clients', 'Actionable analytics across your pipeline'].map((item) => (
              <div key={item} className="flex items-center gap-3 text-sm text-slate-300">
                <CheckCircle2 className="h-4 w-4 text-blue-400" />
                {item}
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-slate-500">© {new Date().getFullYear()} TeamRefine Solutions. All rights reserved.</p>
      </div>

      <div className="flex flex-1 flex-col">
        <div className="flex justify-end p-5">
          <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
            {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </div>
        <div className="flex flex-1 items-start justify-center px-5 pb-16 pt-6 sm:items-center sm:pt-0">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </div>
    </div>
  )
}
