import { Link } from 'react-router-dom'
import { Logo } from '../components/Logo'
import { FREE_LIMITS, PRO_PRICE_LABEL, PRO_PRICE_PERIOD } from '../billing/plan'

// ---------------------------------------------------------------------------
// Illustrations: drawn in code from the real screens, with sample data
// ---------------------------------------------------------------------------

function BrowserFrame({ children, url = 'listentosignal.com' }: { children: React.ReactNode; url?: string }) {
  return (
    <div className="w-full rounded-xl overflow-hidden shadow-2xl shadow-purple-900/10 border border-slate-200 bg-white">
      <div className="bg-slate-100 px-4 py-2.5 flex items-center gap-2 border-b border-slate-200">
        <div className="flex gap-1.5">
          <div className="w-3 h-3 rounded-full bg-red-400" />
          <div className="w-3 h-3 rounded-full bg-yellow-400" />
          <div className="w-3 h-3 rounded-full bg-green-400" />
        </div>
        <div className="flex-1 mx-4 bg-white rounded px-3 py-1 text-xs text-slate-400 border border-slate-200">{url}</div>
      </div>
      {children}
    </div>
  )
}

const SIGNAL = [
  { title: 'Send proposal to Acme', cat: '#3b82f6', meta: 'Today' },
  { title: 'Book school pickup cover', cat: '#ec4899', meta: 'Today' },
  { title: 'File quarterly taxes', cat: '#eab308', meta: 'Tomorrow' },
]

const NOISE = [
  { title: 'Reorganize garage', cat: '#ec4899' },
  { title: 'Draft Q3 newsletter', cat: '#3b82f6' },
  { title: 'Research standing desks', cat: '#22c55e' },
  { title: 'Renew domain names', cat: '#3b82f6' },
]

function SignalPanel({ withSearch = false }: { withSearch?: boolean }) {
  return (
    <div className="px-3 py-3 space-y-4">
      <div>
        <div className="text-xs font-semibold text-slate-800">Signal</div>
        <div className="text-[10px] text-slate-400 mb-2">Must be done in the next 18 hours</div>
        <div className="space-y-1.5">
          {SIGNAL.map((t) => (
            <div key={t.title} className="flex items-start gap-1.5 p-1.5 rounded-md bg-purple-50 border border-purple-100">
              <span className="text-purple-500 text-xs leading-4">⚡</span>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-700 truncate">{t.title}</div>
                <div className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: t.cat }} />
                  <span className="text-[10px] text-slate-400">{t.meta}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <div className="text-xs font-semibold text-slate-800">Noise</div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-slate-400">3/3 signal</span>
            <span className={`w-5 h-5 rounded flex items-center justify-center ${withSearch ? 'bg-purple-50 text-purple-600' : 'text-slate-400'}`}>
              <svg viewBox="0 0 16 16" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5 14 14" /></svg>
            </span>
          </div>
        </div>
        {withSearch && (
          <div className="mb-1.5">
            <div className="border border-purple-400 ring-2 ring-purple-100 rounded-md px-2 py-1 text-[11px] text-slate-700">news<span className="animate-pulse">|</span></div>
            <div className="text-[10px] text-slate-400 mt-0.5">1 match</div>
          </div>
        )}
        <div className="space-y-0.5">
          {(withSearch ? NOISE.filter((n) => n.title.toLowerCase().includes('news')) : NOISE).map((t) => (
            <div key={t.title} className="flex items-center gap-1.5 py-1 px-1.5 rounded-md hover:bg-slate-50">
              <span className="text-slate-300 text-xs">⚡</span>
              <span className="flex-1 text-[11px] text-slate-600 truncate">{t.title}</span>
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: t.cat }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function HeroMockup() {
  const blocks = [
    { top: 0, h: 40, bg: 'bg-green-100', border: 'border-green-500', text: 'text-green-800', sub: 'text-green-600', title: 'Morning run', meta: '1 hr · Health' },
    { top: 80, h: 60, bg: 'bg-blue-100', border: 'border-blue-500', text: 'text-blue-800', sub: 'text-blue-600', title: 'Send proposal to Acme', meta: '1.5 hr · Business · ⚡ Signal' },
    { top: 160, h: 40, bg: 'bg-pink-100', border: 'border-pink-500', text: 'text-pink-800', sub: 'text-pink-600', title: 'School pickup', meta: '1 hr · Family' },
    { top: 220, h: 80, bg: 'bg-purple-100', border: 'border-purple-500', text: 'text-purple-800', sub: 'text-purple-600', title: 'Deep work: Website relaunch', meta: '2 hr · Business' },
  ]
  return (
    <BrowserFrame>
      <div className="flex items-center justify-between px-4 py-2.5 bg-white border-b border-slate-200">
        <Logo size="sm" />
        <div className="hidden sm:flex gap-0.5">
          {['Calendar', 'Family', 'Business', 'Health', 'Finance'].map((v, i) => (
            <div key={v} className={`px-2.5 py-1 rounded-md text-[11px] font-medium ${i === 0 ? 'bg-purple-600 text-white' : 'text-slate-500'}`}>{v}</div>
          ))}
        </div>
        <div className="bg-purple-600 text-white text-[11px] px-2.5 py-1 rounded-md font-medium">+ Add Task</div>
      </div>
      <div className="flex" style={{ height: 330 }}>
        <div className="flex-1 min-w-0 overflow-hidden flex">
          <div className="w-12 flex-shrink-0 border-r border-slate-100">
            {['8 AM', '9 AM', '10 AM', '11 AM', '12 PM', '1 PM', '2 PM', '3 PM'].map((t) => (
              <div key={t} className="h-10 pt-0.5 px-1 text-right"><span className="text-slate-400 text-[10px]">{t}</span></div>
            ))}
          </div>
          <div className="flex-1 relative">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <div key={i} className="h-10 border-b border-slate-100" />)}
            {blocks.map((b) => (
              <div key={b.title} className="absolute left-2 right-2" style={{ top: b.top, height: b.h }}>
                <div className={`h-full rounded-md ${b.bg} border-l-4 ${b.border} px-2 py-1`}>
                  <div className={`text-[11px] font-medium ${b.text} truncate`}>{b.title}</div>
                  <div className={`text-[10px] ${b.sub}`}>{b.meta}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="hidden sm:block w-56 flex-shrink-0 border-l border-slate-200 bg-white overflow-hidden">
          <SignalPanel />
        </div>
      </div>
    </BrowserFrame>
  )
}

const PROJECTS = [
  { n: 1, name: 'Brand refresh', color: '#a855f7', desc: 'New logo, colors and type for every channel.', dates: 'Jan 5 – Jan 23', owner: 'Maya', pct: 100, done: '6/6', dep: null },
  { n: 2, name: 'Website relaunch', color: '#3b82f6', desc: 'Rebuild the marketing site on the new brand.', dates: 'Jan 26 – Feb 20', owner: 'Jordan', pct: 45, done: '5/11', dep: { name: 'Brand refresh', ok: true } },
  { n: 3, name: 'Launch campaign', color: '#f97316', desc: 'Email, social and press for the relaunch.', dates: 'Feb 23 – Mar 13', owner: 'Sam', pct: 0, done: '0/8', dep: { name: 'Website relaunch', ok: false } },
]

function ProjectsMockup() {
  return (
    <BrowserFrame>
      <div className="bg-slate-50 p-4">
        <div className="flex items-center justify-between border-b border-slate-200 mb-3">
          <div className="flex gap-1">
            {['Projects', 'Analytics', 'Gantt'].map((t, i) => (
              <div key={t} className={`px-2.5 py-1.5 -mb-px text-[11px] font-semibold uppercase tracking-wide border-b-2 ${i === 0 ? 'text-purple-600 border-purple-600' : 'text-slate-400 border-transparent'}`}>{t}</div>
            ))}
          </div>
          <div className="mb-1 text-[11px] font-medium text-purple-600 bg-purple-50 px-2 py-1 rounded-md">+ Add Project</div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {PROJECTS.map((p) => (
            <div key={p.n} className={`bg-white border rounded-lg p-3 ${p.n === 2 ? 'border-purple-300 ring-2 ring-purple-100 sm:-rotate-1 shadow-lg' : 'border-slate-200'}`}>
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-slate-300 text-xs">⠿</span>
                  <span className="text-[9px] font-semibold text-slate-500 bg-slate-100 rounded px-1 py-0.5">{p.n}</span>
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: p.color }} />
                  <span className="text-[11px] font-semibold text-slate-800 truncate">{p.name}</span>
                </div>
                <span className="text-[10px] text-slate-400">{p.done}</span>
              </div>
              <p className="text-[10px] text-slate-500 mb-1.5 leading-snug">{p.desc}</p>
              <div className="flex flex-wrap gap-x-2 text-[10px] text-slate-500 mb-1.5">
                <span>📅 {p.dates}</span>
                <span>👤 {p.owner}</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-1 overflow-hidden">
                <div className="h-1 rounded-full bg-purple-500" style={{ width: `${p.pct}%` }} />
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">{p.pct}% complete</div>
              {p.dep && (
                <div className={`text-[10px] mt-1 ${p.dep.ok ? 'text-green-600' : 'text-amber-600'}`}>
                  {p.dep.ok ? `✓ After ${p.dep.name}` : `⏳ Waiting on ${p.dep.name}`}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </BrowserFrame>
  )
}

function GanttMockup() {
  const DAY = 9
  const rows = [
    { name: 'Brand refresh', color: '#a855f7', start: 0, len: 15, pct: 100 },
    { name: 'Website relaunch', color: '#3b82f6', start: 17, len: 20, pct: 45 },
    { name: 'Launch campaign', color: '#f97316', start: 34, len: 15, pct: 0, conflict: true },
  ]
  const ROW = 40
  const W = 52 * DAY
  return (
    <BrowserFrame>
      <div className="flex bg-white">
        <div className="w-32 sm:w-40 flex-shrink-0 border-r border-slate-200">
          <div className="h-8 border-b border-slate-200 px-3 flex items-end pb-1 text-[10px] font-semibold text-slate-500">Project</div>
          {rows.map((r, i) => (
            <div key={r.name} className="px-3 flex flex-col justify-center" style={{ height: ROW }}>
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] text-slate-400">{i + 1}</span>
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: r.color }} />
                <span className="text-[11px] font-medium text-slate-700 truncate">{r.name}</span>
              </div>
              <div className={`text-[9px] pl-3 leading-tight ${r.conflict ? 'text-red-500' : 'text-slate-400'}`}>
                {r.conflict ? 'Starts before Website relaunch ends' : `${r.pct}% done`}
              </div>
            </div>
          ))}
        </div>
        <div className="flex-1 min-w-0 overflow-x-auto">
          <div className="relative" style={{ width: W }}>
            <div className="h-8 border-b border-slate-200 flex items-end pb-1 text-[10px] text-slate-500">
              {['Jan', 'Feb', 'Mar'].map((m, i) => (
                <span key={m} className="font-semibold text-slate-600" style={{ position: 'absolute', left: i * 26 * DAY + 4 }}>{m}</span>
              ))}
            </div>
            <div className="relative" style={{ height: rows.length * ROW }}>
              <div className="absolute top-0 bottom-0 w-px bg-purple-400" style={{ left: 24 * DAY }} />
              {rows.map((r, i) => (
                <div
                  key={r.name}
                  className="absolute rounded overflow-hidden"
                  style={{ left: r.start * DAY, width: r.len * DAY, top: i * ROW + 12, height: 16, backgroundColor: r.color + '40' }}
                >
                  <div className="h-full" style={{ width: `${r.pct}%`, backgroundColor: r.color }} />
                </div>
              ))}
              <svg className="absolute inset-0" width={W} height={rows.length * ROW} aria-hidden="true">
                <defs>
                  <marker id="lp-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L8 4 L0 8 z" fill="#94a3b8" /></marker>
                  <marker id="lp-arrow-red" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L8 4 L0 8 z" fill="#ef4444" /></marker>
                </defs>
                <path d={`M ${15 * DAY} 20 H ${15 * DAY + 6} V 60 H ${17 * DAY}`} fill="none" stroke="#94a3b8" strokeWidth="1.5" markerEnd="url(#lp-arrow)" />
                <path d={`M ${37 * DAY} 60 H ${37 * DAY + 6} V 100 H ${34 * DAY}`} fill="none" stroke="#ef4444" strokeWidth="1.5" strokeDasharray="4 3" markerEnd="url(#lp-arrow-red)" />
              </svg>
            </div>
          </div>
        </div>
      </div>
    </BrowserFrame>
  )
}

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------

const Icon = ({ d }: { d: string }) => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.75} viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d={d} />
  </svg>
)

const FEATURES = [
  {
    icon: 'M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25M3 18.75A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75M3 18.75v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5',
    title: 'Day, week and month views',
    desc: 'Block your day in 30-minute slots, with recurring tasks for the things you do every week.',
  },
  {
    icon: 'M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25H12',
    title: 'Tasks without a date',
    desc: 'Not everything belongs on the calendar. Capture it with no date and it waits in your lists until you need it.',
  },
  {
    icon: 'M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99',
    title: 'Nothing slips',
    desc: "Unfinished tasks roll forward to today on their own, so yesterday's plan never quietly disappears.",
  },
  {
    icon: 'M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z',
    title: 'Analytics by project',
    desc: 'See tasks and hours per project in each area of your life, and where your time is really going.',
  },
  {
    icon: 'M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
    title: 'My Day and habits',
    desc: "A focused view of today's tasks and the habits you're building, with a progress ring to close out the day.",
  },
  {
    icon: 'M2.25 15a4.5 4.5 0 004.5 4.5H18a3.75 3.75 0 001.332-7.257 3 3 0 00-3.758-3.848 5.25 5.25 0 00-10.233 2.33A4.502 4.502 0 002.25 15z',
    title: 'Saved to your account',
    desc: 'Sign in on any device and your tasks, projects and habits are there, kept safe in your own account.',
  },
]

const STEPS = [
  { num: '01', title: 'Capture everything', desc: 'Add tasks with a time, or with no date at all. Sort them into areas like Family, Business, Health and Finance.' },
  { num: '02', title: 'Pick your Signal', desc: 'Choose the three things that truly matter in the next 18 hours. Everything else is Noise, out of your way.' },
  { num: '03', title: 'Plan the big picture', desc: 'Order your projects, set dates and owners, and watch the whole plan come together on the Gantt chart.' },
]

function Check({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className="mt-0.5 w-5 h-5 rounded-full bg-purple-100 text-purple-600 flex items-center justify-center flex-shrink-0">
        <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>
      </span>
      <span className="text-slate-600">{children}</span>
    </li>
  )
}

function Showcase({ eyebrow, title, body, points, image, flip }: {
  eyebrow: string
  title: string
  body: string
  points: string[]
  image: React.ReactNode
  flip?: boolean
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-10 items-center">
      <div className={`lg:col-span-2 ${flip ? 'lg:order-2' : ''}`}>
        <div className="text-xs font-semibold uppercase tracking-wider text-purple-600 mb-3">{eyebrow}</div>
        <h3 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-4 leading-tight">{title}</h3>
        <p className="text-slate-500 mb-5 leading-relaxed">{body}</p>
        <ul className="space-y-2.5 text-sm">
          {points.map((p) => <Check key={p}>{p}</Check>)}
        </ul>
      </div>
      <div className={`lg:col-span-3 min-w-0 ${flip ? 'lg:order-1' : ''}`}>{image}</div>
    </div>
  )
}

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white overflow-x-hidden">
      {/* Nav */}
      <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur border-b border-slate-100">
        <div className="max-w-6xl mx-auto px-6 py-3.5 flex items-center justify-between">
          <Link to="/" aria-label="Listen to Signal home"><Logo /></Link>
          <div className="flex items-center gap-3">
            <a href="#pricing" className="hidden sm:inline text-sm font-medium text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors">
              Pricing
            </a>
            <Link to="/login" className="text-sm font-medium text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors">
              Login
            </Link>
            <Link to="/signup" className="text-sm font-medium text-white bg-purple-600 hover:bg-purple-700 px-4 py-1.5 rounded-lg transition-colors whitespace-nowrap">
              <span className="hidden sm:inline">Get Started Free</span><span className="sm:hidden">Sign up</span>
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="bg-gradient-to-b from-purple-50 to-white pt-20 pb-16 px-6">
        <div className="max-w-3xl mx-auto text-center mb-12">
          <div className="inline-flex items-center gap-2 bg-purple-100 text-purple-700 text-xs font-semibold px-3 py-1.5 rounded-full mb-6">
            <span aria-hidden="true">⚡</span> Three things that matter. Everything else can wait.
          </div>
          <h1 className="text-4xl sm:text-5xl font-extrabold text-slate-900 leading-tight mb-5">
            Cut through the noise.<br />
            <span className="text-purple-600">Listen to the signal.</span>
          </h1>
          <p className="text-lg text-slate-500 mb-8 max-w-xl mx-auto">
            Listen to Signal keeps your most important tasks in front of you, time-blocks the rest of your day, and maps your projects from start to finish.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link to="/signup" className="bg-purple-600 hover:bg-purple-700 text-white font-semibold px-6 py-3 rounded-xl transition-colors text-sm shadow-lg shadow-purple-200">
              Start for free →
            </Link>
            <Link to="/login" className="border border-slate-200 hover:border-slate-300 bg-white text-slate-700 font-medium px-6 py-3 rounded-xl transition-colors text-sm">
              Sign in
            </Link>
          </div>
        </div>
        <div className="max-w-5xl mx-auto px-2 sm:px-4">
          <HeroMockup />
        </div>
      </section>

      {/* Signal & Noise */}
      <section className="py-20 px-6 bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-purple-600 mb-3">The Signal rule</div>
              <h2 className="text-3xl sm:text-4xl font-bold text-slate-900 mb-5 leading-tight">
                Three tasks get your attention. The rest is noise.
              </h2>
              <p className="text-slate-500 mb-6 leading-relaxed">
                A to-do list that holds everything tells you nothing. Listen to Signal lets you promote at most three unfinished tasks to Signal: the things that must be done in the next 18 hours. Everything else sits quietly in Noise until it earns its turn.
              </p>
              <ul className="space-y-2.5 text-sm">
                <Check>Tap ⚡ on any task to promote it to Signal</Check>
                <Check>Search Noise by title, notes, category or project, and promote it in one click</Check>
                <Check>Delete with a safety net: undo for a few seconds after you remove a task</Check>
              </ul>
            </div>
            <div className="flex justify-center">
              <div className="w-full max-w-xs rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-purple-900/10 overflow-hidden">
                <SignalPanel withSearch />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Projects + Gantt */}
      <section className="py-20 px-6 bg-slate-50">
        <div className="max-w-6xl mx-auto space-y-24">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-3xl sm:text-4xl font-bold text-slate-900 mb-3">From today's tasks to this quarter's projects</h2>
            <p className="text-slate-500">Every area of your life gets its own projects, in the order they need to happen.</p>
          </div>
          <Showcase
            eyebrow="Projects"
            title="Projects that know what comes next"
            body="Drag projects into the order they need to happen. Each one waits for the project before it, so you always know what's ready to start and what's blocked."
            points={[
              'Drag and drop to reorder; numbers update instantly',
              'Waiting on and After labels show each dependency at a glance',
              'Description, owner, and start and end dates on every project',
              'Add a task from a project card and it is already filed in the right place',
            ]}
            image={<ProjectsMockup />}
          />
          <Showcase
            flip
            eyebrow="Gantt chart"
            title="See the whole plan on one timeline"
            body="The Gantt tab lays every project out by its start and end dates, with arrows between dependent projects and a marker for today."
            points={[
              'Bars fill in as tasks get done',
              'A red arrow flags a project that starts before the one it waits on has finished',
              'Projects, Analytics and Gantt sit side by side in tabs',
            ]}
            image={<GanttMockup />}
          />
        </div>
      </section>

      {/* Feature grid */}
      <section className="py-20 px-6 bg-white">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold text-slate-900 mb-3">Everything else you need to run your days</h2>
            <p className="text-slate-500">Built for people who are serious about where their time goes.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURES.map((f) => (
              <div key={f.title} className="bg-slate-50 rounded-2xl p-6 border border-slate-100">
                <div className="w-10 h-10 bg-purple-100 rounded-xl flex items-center justify-center text-purple-600 mb-4">
                  <Icon d={f.icon} />
                </div>
                <h3 className="text-base font-semibold text-slate-900 mb-1.5">{f.title}</h3>
                <p className="text-sm text-slate-500 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="py-20 px-6 bg-white border-t border-slate-100">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold text-slate-900 mb-3">Simple pricing</h2>
            <p className="text-slate-500">Start free. Upgrade when your plans outgrow it.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-slate-200 p-7 flex flex-col">
              <h3 className="text-lg font-semibold text-slate-900">Free</h3>
              <p className="mt-2 mb-6"><span className="text-4xl font-extrabold text-slate-900">$0</span></p>
              <ul className="space-y-2.5 text-sm mb-8 flex-1">
                <Check>Signal and Noise, with search</Check>
                <Check>Day, week and month calendar</Check>
                <Check>Up to {FREE_LIMITS.categories} categories</Check>
                <Check>Up to {FREE_LIMITS.projectsPerCategory} projects in each category</Check>
                <Check>Project dependencies, Gantt and analytics</Check>
              </ul>
              <Link to="/signup" className="block text-center border border-slate-200 hover:border-slate-300 text-slate-700 font-semibold px-6 py-3 rounded-xl transition-colors text-sm">
                Start for free
              </Link>
            </div>
            <div className="rounded-2xl border-2 border-purple-500 p-7 flex flex-col relative shadow-xl shadow-purple-100">
              <span className="absolute -top-3 left-7 bg-purple-600 text-white text-xs font-semibold px-2.5 py-1 rounded-full">Pro</span>
              <h3 className="text-lg font-semibold text-slate-900">Pro</h3>
              <p className="mt-2 mb-6">
                <span className="text-4xl font-extrabold text-slate-900">{PRO_PRICE_LABEL}</span>
                <span className="text-slate-500"> / {PRO_PRICE_PERIOD}</span>
              </p>
              <ul className="space-y-2.5 text-sm mb-8 flex-1">
                <Check>Everything in Free</Check>
                <Check>Unlimited categories</Check>
                <Check>Unlimited projects in every category</Check>
                <Check>Cancel anytime from your profile</Check>
              </ul>
              <Link to="/signup" className="block text-center bg-purple-600 hover:bg-purple-700 text-white font-semibold px-6 py-3 rounded-xl transition-colors text-sm shadow-lg shadow-purple-200">
                Get started →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-20 px-6 bg-purple-50">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold text-slate-900 mb-3">How it works</h2>
            <p className="text-slate-500">Three steps from a cluttered list to a clear plan.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {STEPS.map((s) => (
              <div key={s.num} className="text-center">
                <div className="w-12 h-12 bg-purple-600 text-white text-lg font-bold rounded-2xl flex items-center justify-center mx-auto mb-4">{s.num}</div>
                <h3 className="text-base font-semibold text-slate-900 mb-2">{s.title}</h3>
                <p className="text-sm text-slate-500 leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 px-6 bg-white">
        <div className="max-w-xl mx-auto text-center">
          <h2 className="text-3xl font-bold text-slate-900 mb-4">Ready to hear the signal?</h2>
          <p className="text-slate-500 mb-8">Start free, no credit card required. Your plan is saved to your account, ready on any device.</p>
          <Link to="/signup" className="inline-block bg-purple-600 hover:bg-purple-700 text-white font-semibold px-8 py-3.5 rounded-xl transition-colors shadow-lg shadow-purple-200">
            Create your free account →
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-100 py-8 px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <Logo size="sm" />
          <div className="flex items-center gap-4 text-xs text-slate-400">
            <Link to="/login" className="hover:text-slate-600">Login</Link>
            <Link to="/signup" className="hover:text-slate-600">Sign up</Link>
            <span>© {new Date().getFullYear()} Listen to Signal</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
