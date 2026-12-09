import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight, ArrowUpRight, BadgeCheck, CheckCircle2, ChevronDown, ClipboardList, Cloud,
  Code2, Cpu, Database, Globe, Layers, LayoutDashboard, LifeBuoy, Menu, MessageSquare,
  MonitorSmartphone, Moon, PenTool, Rocket, Server, ShieldCheck, Smartphone, Sparkles,
  Sun, TestTube2, X, type LucideIcon,
} from 'lucide-react'
import type { EnquiryType } from '@/types'
import { useTheme } from '@/context/ThemeContext'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface EnquiryLandingConfig {
  label?: string
  description?: string
  enquiryType?: EnquiryType
  companyName?: string
  enquiryTypes?: EnquiryType[]
}

interface Service {
  purpose: EnquiryType
  title: string
  blurb: string
  features: string[]
  icon: LucideIcon
  accent: string
}

const SERVICES: Service[] = [
  {
    purpose: 'Website Development',
    title: 'Website Development',
    blurb: 'High-performing business, portfolio and e-commerce websites that turn visitors into customers.',
    features: ['Business websites', 'Portfolio websites', 'E-commerce websites', 'Landing pages'],
    icon: Globe,
    accent: 'from-sky-500 to-blue-600',
  },
  {
    purpose: 'Web Application',
    title: 'Web Application Development',
    blurb: 'Powerful, secure web applications built for real workflows and real users.',
    features: ['Custom web applications', 'SaaS platforms', 'CRM and ERP systems', 'Admin dashboards'],
    icon: LayoutDashboard,
    accent: 'from-violet-500 to-purple-600',
  },
  {
    purpose: 'Mobile App Development',
    title: 'Mobile App Development',
    blurb: 'Smooth, reliable mobile experiences that feel native on every device.',
    features: ['Android applications', 'iOS applications', 'Flutter applications', 'Cross-platform applications'],
    icon: Smartphone,
    accent: 'from-emerald-500 to-teal-600',
  },
  {
    purpose: 'Custom Software',
    title: 'Custom Software Development',
    blurb: 'Purpose-built software that automates operations and scales with your business.',
    features: ['Business automation', 'Enterprise software', 'Custom management systems', 'API integrations'],
    icon: Cpu,
    accent: 'from-amber-500 to-orange-600',
  },
  {
    purpose: 'UI/UX Design',
    title: 'UI/UX Design',
    blurb: 'Clean, intuitive interfaces designed around the people who use them.',
    features: ['Website design', 'Mobile application design', 'Dashboard design', 'Prototyping'],
    icon: PenTool,
    accent: 'from-rose-500 to-pink-600',
  },
  {
    purpose: 'Maintenance',
    title: 'Maintenance & Support',
    blurb: 'Keep your product fast, secure and evolving long after launch.',
    features: ['Performance tuning', 'Security updates', 'Feature improvements', 'Monitoring & backups'],
    icon: LifeBuoy,
    accent: 'from-cyan-500 to-sky-600',
  },
]

const WHY_CHOOSE: { title: string; text: string; icon: LucideIcon }[] = [
  { title: 'Customized solutions', text: 'Every build is shaped around your goals, not a template.', icon: BadgeCheck },
  { title: 'Modern technologies', text: 'We work with proven, current tools and frameworks.', icon: Cpu },
  { title: 'Responsive designs', text: 'Experiences that look sharp on desktop, tablet and mobile.', icon: MonitorSmartphone },
  { title: 'Scalable architecture', text: 'Clean foundations that grow with your product and team.', icon: Layers },
  { title: 'Quality development', text: 'Reviewed code, careful testing and dependable delivery.', icon: ShieldCheck },
  { title: 'Ongoing support', text: 'Maintenance, improvements and help whenever you need it.', icon: LifeBuoy },
]

const PROCESS: { title: string; text: string; icon: LucideIcon }[] = [
  { title: 'Discuss Your Idea', text: 'We listen to your goals, users and constraints in a focused discovery call.', icon: MessageSquare },
  { title: 'Requirement Analysis', text: 'We map features, priorities and success criteria into a clear scope.', icon: ClipboardList },
  { title: 'Planning & Design', text: 'Architecture, wireframes and UI design come together into a plan.', icon: PenTool },
  { title: 'Development', text: 'We build in reliable increments with regular, transparent updates.', icon: Code2 },
  { title: 'Testing', text: 'Quality checks across devices, flows and edge cases before launch.', icon: TestTube2 },
  { title: 'Launch & Support', text: 'We deploy, monitor and keep improving your product after go-live.', icon: Rocket },
]

const TECH_GROUPS: { title: string; icon: LucideIcon; items: string[] }[] = [
  { title: 'Frontend', icon: Code2, items: ['React.js', 'Next.js', 'JavaScript', 'TypeScript', 'Tailwind CSS'] },
  { title: 'Backend', icon: Server, items: ['Node.js', 'Express.js', 'Python', 'FastAPI'] },
  { title: 'Mobile', icon: Smartphone, items: ['Flutter', 'React Native'] },
  { title: 'Data', icon: Database, items: ['MongoDB', 'PostgreSQL', 'MySQL', 'Redis'] },
  { title: 'Cloud & DevOps', icon: Cloud, items: ['AWS', 'Docker', 'Vercel', 'CI/CD'] },
]

const PORTFOLIO: { title: string; summary: string; tech: string[]; icon: LucideIcon; gradient: string }[] = [
  {
    title: 'E-commerce Storefront',
    summary: 'A conversion-focused storefront concept with product discovery, cart and checkout.',
    tech: ['Next.js', 'Stripe', 'PostgreSQL'],
    icon: Globe,
    gradient: 'from-sky-500/20 via-blue-500/10 to-transparent',
  },
  {
    title: 'SaaS Analytics Dashboard',
    summary: 'A multi-tenant dashboard concept with role-based views and reporting modules.',
    tech: ['React', 'Node.js', 'MongoDB'],
    icon: LayoutDashboard,
    gradient: 'from-violet-500/20 via-purple-500/10 to-transparent',
  },
  {
    title: 'Cross-platform Mobile App',
    summary: 'A Flutter app concept for onboarding, notifications and offline-first data.',
    tech: ['Flutter', 'FastAPI'],
    icon: Smartphone,
    gradient: 'from-emerald-500/20 via-teal-500/10 to-transparent',
  },
  {
    title: 'Custom CRM Platform',
    summary: 'An internal operations concept covering leads, projects, invoicing and team roles.',
    tech: ['React', 'Express', 'MongoDB'],
    icon: Cpu,
    gradient: 'from-amber-500/20 via-orange-500/10 to-transparent',
  },
]

const FAQS: { question: string; answer: string }[] = [
  {
    question: 'How much does a project cost?',
    answer: 'Every project is priced around its scope, complexity and timeline. After a short discovery call we share a clear, itemised estimate so you know exactly what is included before work begins.',
  },
  {
    question: 'How long does a project take?',
    answer: 'Timelines depend on the features involved. Small websites can take a few weeks, while larger web or mobile applications are delivered in planned phases with regular progress updates.',
  },
  {
    question: 'Can you build custom features?',
    answer: 'Yes. Custom functionality is our focus — from unique workflows and integrations to dashboards, automation and APIs tailored to how your business operates.',
  },
  {
    question: 'Do you provide maintenance and support?',
    answer: 'We offer ongoing support, security updates, performance tuning and feature improvements, so your product keeps running smoothly long after launch.',
  },
  {
    question: 'How do you choose the technology stack?',
    answer: 'We select tools based on your goals, budget, performance needs and long-term maintainability — not trends. You get a stack that is reliable today and easy to grow.',
  },
  {
    question: 'Can I book a project consultation?',
    answer: 'Absolutely. Use the enquiry form on this page to share your requirements, verify your contact details and submit — our team will get back to you to schedule a consultation.',
  },
]

function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -60px 0px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={cn(
        'transition-all duration-700 ease-out motion-reduce:transition-none',
        visible ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0',
        className,
      )}
    >
      {children}
    </div>
  )
}

function SectionHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description?: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <span className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-primary">
        {eyebrow}
      </span>
      <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {description && <p className="mt-3 text-sm text-muted-foreground sm:text-base">{description}</p>}
    </div>
  )
}

export function EnquiryLanding({ config, onStart }: { config: EnquiryLandingConfig; onStart: (purpose?: string) => void }) {
  const { resolvedTheme, toggleTheme } = useTheme()
  const [menuOpen, setMenuOpen] = useState(false)

  const company = config.companyName || 'TeamRefine Solutions'
  const label = config.label || 'Software Development Agency'
  const allowed = config.enquiryType
    ? [String(config.enquiryType)]
    : (config.enquiryTypes ?? []).map(String)
  const navLinks = [
    { label: 'Services', href: '#services' },
    { label: 'Why us', href: '#why' },
    { label: 'Process', href: '#process' },
    { label: 'Work', href: '#work' },
    { label: 'FAQ', href: '#faq' },
  ]

  useEffect(() => {
    const root = document.documentElement
    const previous = root.style.scrollBehavior
    root.style.scrollBehavior = 'smooth'
    return () => {
      root.style.scrollBehavior = previous
    }
  }, [])

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <a href="#top" className="flex items-center gap-2.5" onClick={() => setMenuOpen(false)}>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-primary to-indigo-500 text-white shadow-lg shadow-primary/25">
              <Code2 className="h-5 w-5" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-sm font-semibold tracking-tight">{company}</span>
              <span className="text-[11px] text-muted-foreground">Software Development Studio</span>
            </span>
          </a>

          <nav className="hidden items-center gap-7 text-sm text-muted-foreground md:flex">
            {navLinks.map((link) => (
              <a key={link.href} href={link.href} className="transition-colors hover:text-foreground">{link.label}</a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
              {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Button className="hidden sm:inline-flex" onClick={() => onStart()}>
              Get a Quote <ArrowRight className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              onClick={() => setMenuOpen((value) => !value)}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
          </div>
        </div>

        {menuOpen && (
          <div className="border-t border-border/60 bg-background md:hidden">
            <nav className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-3">
              {navLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  {link.label}
                </a>
              ))}
              <Button className="mt-2" onClick={() => { setMenuOpen(false); onStart() }}>
                Get a Quote <ArrowRight className="h-4 w-4" />
              </Button>
            </nav>
          </div>
        )}
      </header>

      {/* Hero */}
      <section id="top" className="relative overflow-hidden scroll-mt-24">
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-50 dark:opacity-20" />
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-primary/20 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 top-32 h-64 w-64 rounded-full bg-indigo-500/10 blur-3xl" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-24">
          <div className="animate-in">
            <span className="inline-flex items-center gap-2 rounded-full border bg-card/80 px-3 py-1 text-xs font-medium text-primary shadow-sm">
              <Sparkles className="h-3.5 w-3.5" /> {label}
            </span>
            <h1 className="mt-6 text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
              Turning Your Ideas Into{' '}
              <span className="bg-gradient-to-r from-primary via-indigo-500 to-cyan-500 bg-clip-text text-transparent">
                Powerful Digital Solutions.
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-base text-muted-foreground sm:text-lg">
              {config.description || 'We design and build modern websites, web applications, mobile apps and custom software that help ambitious businesses launch faster, look sharper and grow with confidence.'}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button size="lg" onClick={() => onStart()} className="shadow-lg shadow-primary/20">
                Start Your Project <ArrowRight className="h-4 w-4" />
              </Button>
              <Button size="lg" variant="outline" asChild>
                <a href="#services">Explore Services</a>
              </Button>
            </div>
            <div className="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
              {['Website Development', 'Web Applications', 'Mobile Apps', 'Custom Software'].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-primary" /> {item}
                </span>
              ))}
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-md lg:max-w-none">
            <div className="absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-primary/20 via-indigo-500/10 to-cyan-400/20 blur-2xl" />
            <div className="relative overflow-hidden rounded-2xl border bg-card shadow-2xl">
              <div className="flex items-center gap-2 border-b bg-muted/50 px-4 py-3">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <span className="ml-2 rounded-md bg-background/70 px-2 py-0.5 text-[11px] text-muted-foreground">app.yourproduct.com</span>
              </div>
              <div className="space-y-4 p-5">
                <div className="flex items-center justify-between">
                  <div className="space-y-1.5">
                    <div className="h-3 w-28 rounded bg-muted-foreground/20" />
                    <div className="h-2.5 w-20 rounded bg-muted-foreground/10" />
                  </div>
                  <div className="h-8 w-24 rounded-lg bg-gradient-to-r from-primary to-indigo-500 opacity-80" />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="rounded-xl border bg-background/60 p-3">
                      <div className="h-2 w-10 rounded bg-muted-foreground/20" />
                      <div className="mt-2 h-4 w-12 rounded bg-muted-foreground/30" />
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border bg-background/60 p-4">
                  <div className="flex items-end gap-2" aria-hidden="true">
                    {[38, 62, 46, 78, 56, 88, 70].map((height, index) => (
                      <div
                        key={index}
                        className="flex-1 rounded-t bg-gradient-to-t from-primary/40 to-primary"
                        style={{ height: `${height}px` }}
                      />
                    ))}
                  </div>
                </div>
                <div className="space-y-2">
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="flex items-center gap-3 rounded-lg border bg-background/60 px-3 py-2">
                      <div className="h-6 w-6 rounded-md bg-primary/15" />
                      <div className="h-2 flex-1 rounded bg-muted-foreground/15" />
                      <div className="h-2 w-10 rounded bg-muted-foreground/20" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="absolute -left-4 top-24 hidden rounded-xl border bg-card px-3 py-2 text-xs font-medium shadow-lg sm:block">
              <span className="text-primary">React</span> + <span className="text-primary">Node</span>
            </div>
            <div className="absolute -bottom-5 right-4 hidden rounded-xl border bg-card px-3 py-2 text-xs font-medium shadow-lg sm:block">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Built to scale</span>
            </div>
          </div>
        </div>
      </section>

      {/* Services */}
      <section id="services" className="scroll-mt-24 border-t border-border/60 bg-muted/30 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            eyebrow="Services"
            title="Software solutions for every stage"
            description="From a first website to a full custom platform, we design and build products that are fast, reliable and ready to grow."
          />
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map((service, index) => {
              const highlighted = allowed.includes(service.purpose)
              const Icon = service.icon
              return (
                <Reveal key={service.purpose} delay={index * 60} className="h-full">
                  <article
                    className={cn(
                      'group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-card p-6 transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-xl',
                      highlighted && 'border-primary/50 ring-1 ring-primary/20',
                    )}
                  >
                    {highlighted && (
                      <span className="absolute right-4 top-4 rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                        Selected purpose
                      </span>
                    )}
                    <span className={cn('grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br text-white shadow-lg', service.accent)}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="mt-5 text-lg font-semibold">{service.title}</h3>
                    <p className="mt-2 text-sm text-muted-foreground">{service.blurb}</p>
                    <ul className="mt-4 space-y-2">
                      {service.features.map((feature) => (
                        <li key={feature} className="flex items-start gap-2 text-sm text-muted-foreground">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => onStart(service.purpose)}
                      className="mt-6 inline-flex items-center justify-between gap-2 rounded-lg border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground"
                    >
                      Get Started
                      <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                    </button>
                  </article>
                </Reveal>
              )
            })}
          </div>
        </div>
      </section>

      {/* Why choose us */}
      <section id="why" className="scroll-mt-24 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            eyebrow="Why choose us"
            title="A partner focused on your outcome"
            description="We combine thoughtful design, solid engineering and clear communication at every step."
          />
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {WHY_CHOOSE.map((item, index) => {
              const Icon = item.icon
              return (
                <Reveal key={item.title} delay={index * 50} className="h-full">
                  <div className="group h-full rounded-2xl border bg-card p-6 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="mt-4 font-semibold">{item.title}</h3>
                    <p className="mt-1.5 text-sm text-muted-foreground">{item.text}</p>
                  </div>
                </Reveal>
              )
            })}
          </div>
        </div>
      </section>

      {/* Process */}
      <section id="process" className="scroll-mt-24 border-t border-border/60 bg-muted/30 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            eyebrow="Our process"
            title="From idea to launch, without guesswork"
            description="A clear, collaborative development process that keeps you informed and in control."
          />
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {PROCESS.map((step, index) => {
              const Icon = step.icon
              return (
                <Reveal key={step.title} delay={index * 60} className="h-full">
                  <div className="relative h-full rounded-2xl border bg-card p-6">
                    <div className="flex items-center gap-3">
                      <span className="grid h-9 w-9 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                        {index + 1}
                      </span>
                      <Icon className="h-5 w-5 text-muted-foreground" />
                    </div>
                    <h3 className="mt-4 font-semibold">{step.title}</h3>
                    <p className="mt-1.5 text-sm text-muted-foreground">{step.text}</p>
                  </div>
                </Reveal>
              )
            })}
          </div>
        </div>
      </section>

      {/* Technologies */}
      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            eyebrow="Technologies"
            title="Built with modern, dependable tools"
            description="We choose the right stack for your product — proven, maintainable and ready to scale."
          />
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {TECH_GROUPS.map((group, index) => {
              const Icon = group.icon
              return (
                <Reveal key={group.title} delay={index * 50} className="h-full">
                  <div className="h-full rounded-2xl border bg-card p-6">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Icon className="h-4 w-4 text-primary" /> {group.title}
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {group.items.map((item) => (
                        <span key={item} className="rounded-full border bg-background px-3 py-1 text-xs font-medium text-muted-foreground">
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>
                </Reveal>
              )
            })}
          </div>
        </div>
      </section>

      {/* Portfolio */}
      <section id="work" className="scroll-mt-24 border-t border-border/60 bg-muted/30 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            eyebrow="Portfolio"
            title="Concept previews of what we build"
            description="A look at the kinds of products we create. Real case studies will be added here as projects are completed."
          />
          <div className="mt-12 grid gap-5 sm:grid-cols-2">
            {PORTFOLIO.map((item, index) => {
              const Icon = item.icon
              return (
                <Reveal key={item.title} delay={index * 60} className="h-full">
                  <article className="group h-full overflow-hidden rounded-2xl border bg-card transition-all duration-300 hover:-translate-y-1 hover:shadow-xl">
                    <div className={cn('relative flex h-40 items-center justify-center bg-gradient-to-br', item.gradient)}>
                      <div className="grid h-16 w-16 place-items-center rounded-2xl border bg-card/80 text-primary shadow-lg backdrop-blur">
                        <Icon className="h-8 w-8" />
                      </div>
                      <span className="absolute right-4 top-4 rounded-full border bg-background/80 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground backdrop-blur">
                        Concept preview
                      </span>
                    </div>
                    <div className="p-6">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="font-semibold">{item.title}</h3>
                        <ArrowUpRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                      </div>
                      <p className="mt-2 text-sm text-muted-foreground">{item.summary}</p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {item.tech.map((tech) => (
                          <span key={tech} className="rounded-full border bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {tech}
                          </span>
                        ))}
                      </div>
                    </div>
                  </article>
                </Reveal>
              )
            })}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-24 py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            eyebrow="FAQ"
            title="Questions, answered"
            description="Everything you need to know before starting your project."
          />
          <div className="mt-10 space-y-3">
            {FAQS.map((faq) => (
              <details key={faq.question} className="group rounded-xl border bg-card px-5 py-4 transition-colors open:border-primary/40">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium [&::-webkit-details-marker]:hidden">
                  {faq.question}
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-sm text-muted-foreground">{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="px-4 pb-20 sm:px-6 lg:px-8">
        <div className="relative mx-auto max-w-5xl overflow-hidden rounded-3xl border bg-gradient-to-br from-primary/10 via-card to-indigo-500/10 p-8 text-center shadow-xl sm:p-14">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-primary/20 blur-3xl" />
          <div className="relative">
            <span className="inline-flex items-center gap-2 rounded-full border bg-background/80 px-3 py-1 text-xs font-medium text-primary">
              <Sparkles className="h-3.5 w-3.5" /> Let’s build something great
            </span>
            <h2 className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">Ready to start your project?</h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground sm:text-base">
              Share your idea and requirements. Verify your contact details and we will get back to you with the next steps.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Button size="lg" onClick={() => onStart()} className="shadow-lg shadow-primary/20">
                Start Your Project <ArrowRight className="h-4 w-4" />
              </Button>
              <Button size="lg" variant="outline" asChild>
                <a href="#services">Review Services</a>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-border/60 bg-card/50 py-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-primary to-indigo-500 text-white">
              <Code2 className="h-4 w-4" />
            </span>
            <div className="leading-none">
              <p className="text-sm font-semibold">{company}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">Web · Mobile · Custom Software</p>
            </div>
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
            {navLinks.map((link) => (
              <a key={link.href} href={link.href} className="transition-colors hover:text-foreground">{link.label}</a>
            ))}
          </nav>
          <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} {company}. All rights reserved.</p>
        </div>
      </footer>
    </div>
  )
}
