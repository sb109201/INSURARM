import { useEffect, useState } from 'react'
import { KycForm } from './KycForm.tsx'
import { QuoteAccept } from './QuoteAccept.tsx'
import { allows, canSee, deskKind, hintFor } from './access.ts'
import { Assistant } from './Assistant.tsx'
import { Drawers } from './drawers.tsx'
import { Forms } from './forms.tsx'
import { TODAY } from './format.ts'
import { buildNotices } from './notices.ts'
import { claimOpen } from './rules.ts'
import { useCrm, CrmProvider } from './store.tsx'
import type { View } from './types.ts'
import { ROLES } from './types.ts'
import { AdminPolicies, AdminProposals, AllRecords, Employees, LeadRules, PaymentsCommissions, Settings } from './views/AdminWork.tsx'
import { Assign } from './views/Assign.tsx'
import { ClaimsQueue, ClaimsReport, PendingDocs, RegisterClaim } from './views/ClaimWork.tsx'
import { Claims } from './views/Claims.tsx'
import { Customers } from './views/Customers.tsx'
import { Desk } from './views/Desk.tsx'
import { Leads } from './views/Leads.tsx'
import { Pipeline } from './views/Pipeline.tsx'
import { Policies } from './views/Policies.tsx'
import { Premiums } from './views/Premiums.tsx'
import { Proposals } from './views/Proposals.tsx'
import { Quotes } from './views/Quotes.tsx'
import { FollowUps } from './views/FollowUps.tsx'
import { Renewals } from './views/Renewals.tsx'
import { Reports } from './views/Reports.tsx'
import { Team } from './views/Team.tsx'
import { Tickets } from './views/Tickets.tsx'

const SECTIONS: { id: View; label: string }[] = [
  { id: 'desk', label: 'Dashboard' },
  { id: 'leads', label: 'Leads' },
  { id: 'quotes', label: 'Quotations' },
  { id: 'proposals', label: 'Proposals' },
  { id: 'customers', label: 'Customers' },
  { id: 'policies', label: 'Policies' },
  { id: 'renewals', label: 'Renewals' },
  { id: 'premiums', label: 'Premiums' },
  { id: 'claims', label: 'Claims' },
  { id: 'tickets', label: 'Tickets' },
  { id: 'team', label: 'Team' },
  { id: 'followups', label: 'Follow-ups' },
  { id: 'reports', label: 'Reports' },
]

const WORKSPACES: Record<ReturnType<typeof deskKind>, { id: string; label: string; views: View[] }[]> = {
  org: [
    { id: 'desk', label: 'Dashboard', views: ['desk'] },
    { id: 'proposals', label: 'Proposals to Check', views: ['proposals'] },
    { id: 'policies', label: 'Policies', views: ['policies'] },
    { id: 'finance', label: 'Payments & Commissions', views: ['premiums'] },
    { id: 'people', label: 'Employees & Roles', views: ['team'] },
    { id: 'rules', label: 'Lead Sources & Rules', views: ['customers'] },
    { id: 'records', label: 'All Records', views: ['leads'] },
    { id: 'reports', label: 'Reports', views: ['reports'] },
    { id: 'settings', label: 'Settings', views: ['quotes'] },
  ],
  sales: [
    { id: 'desk', label: 'Team Dashboard', views: ['desk'] },
    { id: 'assign', label: 'Lead Assignment', views: ['leads'] },
    { id: 'pipeline', label: 'Team Pipeline', views: ['followups'] },
    { id: 'performance', label: 'Agent Performance', views: ['team'] },
    { id: 'renewals', label: 'Team Renewals', views: ['renewals'] },
  ],
  agent: [
    { id: 'desk', label: 'Dashboard', views: ['desk'] },
    { id: 'leads', label: 'My Leads', views: ['leads'] },
    { id: 'followups', label: 'Follow-ups', views: ['followups'] },
    { id: 'customers', label: 'My Customers', views: ['customers'] },
    { id: 'deals', label: 'Quotes & Proposals', views: ['quotes'] },
    { id: 'renewals', label: 'Renewals', views: ['renewals'] },
    { id: 'performance', label: 'My Performance', views: ['reports'] },
  ],
  ops: [
    { id: 'desk', label: 'Dashboard', views: ['desk'] },
    { id: 'queue', label: 'Queue', views: ['proposals', 'customers'] },
    { id: 'policies', label: 'Policies', views: ['policies'] },
  ],
  claims: [
    { id: 'desk', label: 'Dashboard', views: ['desk'] },
    { id: 'queue', label: 'Claims Queue', views: ['claims'] },
    { id: 'register', label: 'Register Claim', views: ['policies'] },
    { id: 'docs', label: 'Pending Documents', views: ['customers'] },
    { id: 'report', label: 'Claims Report', views: ['reports'] },
  ],
  support: [
    { id: 'desk', label: 'Dashboard', views: ['desk'] },
    { id: 'service', label: 'Service', views: ['tickets'] },
  ],
}

function sectionLabel(view: View) {
  return SECTIONS.find((item) => item.id === view)?.label ?? view
}

const COPY: Record<View, { title: string; lede: string }> = {
  desk: {
    title: 'Dashboard',
    lede: 'In-force premium, money still due, and the renewal calls that are open.',
  },
  leads: {
    title: 'Leads',
    lede: 'Prospects before they are customers. Priority is based on source and line, not a hidden model.',
  },
  customers: {
    title: 'Customers',
    lede: 'Households and businesses on the book, with consent, a masked PAN, and the policies they hold.',
  },
  quotes: {
    title: 'Quotations',
    lede: 'A draft, a sent quote, and an acceptance. None of these issue a policy.',
  },
  proposals: {
    title: 'Proposals',
    lede: 'Submitted to the insurer’s workflow. Policy operations tracks the file. The insurer decides the risk.',
  },
  policies: {
    title: 'Policies',
    lede: 'Cover is issued only after the quote is accepted, premium is in, KYC is verified, and consent is on file.',
  },
  premiums: {
    title: 'Premiums',
    lede: 'Receipts, dues, and refunds. Recording money does not issue the policy.',
  },
  claims: {
    title: 'Claims',
    lede: 'Registration, document checklist, insurer response, and settlement.',
  },
  renewals: {
    title: 'Renewals',
    lede: 'Calls at 30, 15, and 7 days. Logging the call is separate from binding the next term.',
  },
  tickets: {
    title: 'Tickets',
    lede: 'Document requests, nominee changes, renewal questions, and payment issues.',
  },
  team: {
    title: 'Team',
    lede: 'Team leaderboard against the premium target. A team under 75% emails the sales manager.',
  },
  followups: {
    title: 'Follow-ups',
    lede: 'Every open lead that already has a date to call back.',
  },
  reports: {
    title: 'Reports',
    lede: 'Premium, persistency, and agent performance from the book you can see.',
  },
}

const DESK_COPY: Record<ReturnType<typeof deskKind>, { title: string; lede: string }> = {
  org: {
    title: 'Dashboard',
    lede: 'In-force premium, money still due, and the renewal calls that are open.',
  },
  sales: {
    title: 'Dashboard',
    lede: 'The team pipeline, follow-ups that are late, and leads nobody has contacted.',
  },
  agent: {
    title: 'Dashboard',
    lede: 'Your leads, follow-ups, proposals, renewals, and commission.',
  },
  ops: {
    title: 'Dashboard',
    lede: 'Proposals waiting on documents or the insurer. Recording a policy is separate from accepting the risk.',
  },
  claims: {
    title: 'Dashboard',
    lede: 'Open files, the reserve, and claims waiting on the insurer.',
  },
  support: {
    title: 'Dashboard',
    lede: 'Open service tickets, and renewal calls that still need a conversation.',
  },
}

export default function App() {
  return (
    <CrmProvider>
      <Gate />
    </CrmProvider>
  )
}

function useHash() {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const sync = () => setHash(window.location.hash)
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  return hash
}

function Gate() {
  const hash = useHash()
  const kyc = /^#kyc\/(lead|customer)\/([A-Za-z0-9_]+)$/.exec(hash)
  if (kyc) return <KycForm kind={kyc[1] === 'customer' ? 'customer' : 'lead'} id={kyc[2]} />
  const quote = /^#quote\/(lead|customer)\/([A-Za-z0-9_]+)$/.exec(hash)
  if (quote) return <QuoteAccept kind={quote[1] === 'customer' ? 'customer' : 'lead'} id={quote[2]} />
  return <Shell />
}

function rolePageCopy(kind: ReturnType<typeof deskKind>, view: View) {
  if (kind === 'org') {
    const pages: Partial<Record<View, { title: string; lede: string }>> = {
      desk: {
        title: 'Dashboard',
        lede: 'Leads, policies, premium collected, open claims, renewals due, and proposals waiting for a check.',
      },
      proposals: {
        title: 'Proposals to Check',
        lede: 'Customer, agent, insurer, and the papers on file. Missing papers go back to the agent.',
      },
      policies: {
        title: 'Policies',
        lede: 'Policy number, cover dates, premium, and status.',
      },
      leads: {
        title: 'All Records',
        lede: 'Search leads, customers, policies, and claims.',
      },
      team: {
        title: 'Employees & Roles',
        lede: 'Name, role, manager, open leads, and when they were last active.',
      },
      customers: {
        title: 'Lead Sources & Rules',
        lede: 'Leads and conversion by source. Round robin skips a source that is off or set to manual.',
      },
      premiums: {
        title: 'Payments & Commissions',
        lede: 'Premium paid, and the commission still due or already received.',
      },
      reports: {
        title: 'Reports',
        lede: 'Premium by agent, product line, and insurer.',
      },
      quotes: {
        title: 'Settings',
        lede: 'Insurers, products, and when renewal reminders are raised.',
      },
    }
    return pages[view] ?? null
  }
  if (kind === 'sales') {
    const pages: Partial<Record<View, { title: string; lede: string }>> = {
      desk: {
        title: 'Team Dashboard',
        lede: 'Unassigned leads, today’s calls, conversion, team premium, and renewals at risk.',
      },
      leads: {
        title: 'Lead Assignment',
        lede: 'Unassigned leads, a bulk assign, and moving a lead from one agent to another.',
      },
      followups: {
        title: 'Team Pipeline',
        lede: 'Every team lead by stage. Stuck leads are flagged.',
      },
      team: {
        title: 'Agent Performance',
        lede: 'Calls, conversions, and premium against each agent’s target.',
      },
      renewals: {
        title: 'Team Renewals',
        lede: 'Inside 7 days the customer has a reminder and the policy is at risk.',
      },
    }
    return pages[view] ?? null
  }
  if (kind === 'claims') {
    const pages: Partial<Record<View, { title: string; lede: string }>> = {
      desk: {
        title: 'Dashboard',
        lede: 'New files, documents still out, reviews, overdue claims, and what settled this month.',
      },
      claims: {
        title: 'Claims Queue',
        lede: 'Every claim, with the papers received and how long it has been open.',
      },
      policies: {
        title: 'Register Claim',
        lede: 'Find the policy, then enter the incident.',
      },
      customers: {
        title: 'Pending Documents',
        lede: 'Missing papers, how long they have been waiting, and the last reminder.',
      },
      reports: {
        title: 'Claims Report',
        lede: 'Claims, decisions, and amount settled by insurer.',
      },
    }
    return pages[view] ?? null
  }
  if (kind !== 'agent') return null
  const pages: Partial<Record<View, { title: string; lede: string }>> = {
    desk: {
      title: 'Dashboard',
      lede: 'Who to call, quotes waiting, renewals inside 30 days, and premium sold this month.',
    },
    leads: {
      title: 'My Leads',
      lede: 'Call, then choose Interested, Call later, Not connected, or Not interested. Five missed tries send it back to the manager.',
    },
    followups: {
      title: 'Follow-ups',
      lede: 'Today’s callbacks, overdue dates, and leads you snoozed.',
    },
    customers: {
      title: 'My Customers',
      lede: 'Profile, KYC, family, and the policies already on your book.',
    },
    quotes: {
      title: 'Quotes & Proposals',
      lede: 'Compare plans, send a quote, and track the proposal.',
    },
    proposals: {
      title: 'Quotes & Proposals',
      lede: 'Compare plans, send a quote, and track the proposal.',
    },
    renewals: {
      title: 'Renewals',
      lede: 'A task at 30 days, a call and quote at 15, and a customer reminder at 7. Then renewed, or lost with a reason.',
    },
    reports: {
      title: 'My Performance',
      lede: 'Calls, conversions, and premium sold against your target.',
    },
  }
  return pages[view] ?? null
}

function Shell() {
  const crm = useCrm()
  const kind = deskKind(crm.user)
  const copy = rolePageCopy(kind, crm.view) ?? (crm.view === 'desk' ? DESK_COPY[kind] : COPY[crm.view])
  const items = WORKSPACES[kind]
    .map((item) => ({
      ...item,
      views: item.views.filter((view) => canSee(view, crm.user)),
    }))
    .filter((item) => item.views.length > 0)
  const group = items.find((item) => item.views.includes(crm.view))
  const tabs = group && group.views.length > 1 ? group.views : []

  useEffect(() => {
    document.title = `${copy.title} · Pyro`
  }, [copy.title])

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="mark" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path
                d="M12 3 5 6v6c0 4.2 2.8 7.2 7 8.5 4.2-1.3 7-4.3 7-8.5V6l-7-3Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              />
              <path d="M8.5 12.2 11 14.5 15.5 9.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </span>
          <div>
            <strong>Pyro</strong>
            <em>Insurance CRM</em>
          </div>
        </div>
        <label className="role-box">
          <span>Sign in as</span>
          <select value={crm.user.id} onChange={(event) => crm.setUser(event.target.value)} aria-label="Sign in as">
            {ROLES.map((role) => {
              const people = crm.data.users.filter((person) => person.roles.includes(role))
              const person = people.find((item) => item.id === crm.user.id) ?? people[0]
              if (!person) return null
              return (
                <option key={role} value={person.id}>
                  {role}
                </option>
              )
            })}
          </select>
          <small>{hintFor(crm.user)}</small>
        </label>
        <nav className="nav">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={group?.id === item.id ? 'nav-btn on' : 'nav-btn'}
              aria-current={group?.id === item.id ? 'page' : undefined}
              onClick={() => {
                crm.closeFocus()
                crm.setView(item.views[0] ?? 'desk')
              }}
            >
              {item.label}
              <NavCount views={item.views} />
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <p>The sample book stays in this browser. PAN is stored masked. Aadhaar is not collected.</p>
          <button type="button" className="btn ghost tiny" onClick={crm.restore}>
            Restore sample book
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div>
            <h1>{copy.title}</h1>
            <p className="lede">{copy.lede}</p>
          </div>
          <div className="top-actions">
            <Assistant />
            <Notices />
            <input
              className="search"
              value={crm.query}
              onChange={(event) => crm.setQuery(event.target.value)}
              placeholder="Search this view"
              aria-label="Search this view"
            />
            <HeaderActions />
          </div>
        </header>
        {tabs.length > 0 ? (
          <div className="filters">
            <label className="filter-line">
              <span>{group?.label}</span>
              <select className="filter-select" value={crm.view} onChange={(event) => crm.setView(event.target.value as View)}>
                {tabs.map((view) => (
                  <option key={view} value={view}>
                    {sectionLabel(view)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}
        <View key={crm.preset ?? 'full'} />
      </main>
      {crm.modal ? <Forms /> : crm.focus ? <Drawers /> : null}
      {crm.toast ? (
        <button type="button" className="toast" onClick={crm.dismissToast}>
          {crm.toast}
        </button>
      ) : null}
    </div>
  )
}

function Notices() {
  const crm = useCrm()
  const [open, setOpen] = useState(false)
  const items = buildNotices(crm.user, crm.book)

  return (
    <div className="bell">
      <button
        type="button"
        className="bell-btn"
        aria-label={items.length === 1 ? '1 notification' : items.length ? `${items.length} notifications` : 'Notifications'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 3a5 5 0 0 0-5 5v2.1c0 .7-.3 1.4-.8 1.9L4.6 13.6A1.5 1.5 0 0 0 5.7 16h12.6a1.5 1.5 0 0 0 1.1-2.4l-1.6-1.6a2.6 2.6 0 0 1-.8-1.9V8a5 5 0 0 0-5-5Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path d="M9.5 16a2.5 2.5 0 0 0 5 0" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
        {items.length > 0 ? <span className="bell-count">{items.length}</span> : null}
      </button>
      {open ? (
        <>
          <button type="button" className="bell-backdrop" aria-label="Close notifications" onClick={() => setOpen(false)} />
          <div className="notice-panel" role="dialog" aria-label="Notifications">
            <header>
              <strong>Notifications</strong>
              <span>{items.length ? `${items.length} waiting` : 'Clear'}</span>
            </header>
            {items.length === 0 ? <p>Nothing needs attention.</p> : null}
            <ul>
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      crm.setView(item.view)
                      if (item.focus) crm.openFocus(item.focus)
                      setOpen(false)
                    }}
                  >
                    <strong>{item.title}</strong>
                    <small>{item.detail}</small>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : null}
    </div>
  )
}

function countFor(view: View, book: ReturnType<typeof useCrm>['book']) {
  if (view === 'claims') return book.claims.filter((claim) => claimOpen(claim.status)).length
  if (view === 'proposals') {
    return book.proposals.filter((proposal) => proposal.status !== 'Policy issued' && proposal.status !== 'Rejected').length
  }
  if (view === 'tickets') return book.tickets.filter((ticket) => ticket.status !== 'Resolved').length
  if (view === 'renewals') {
    return new Set(
      book.reminders.filter((reminder) => reminder.status === 'Open' && reminder.window === 7).map((reminder) => reminder.policyId),
    ).size
  }
  if (view === 'leads') {
    return book.leads.filter((lead) => !lead.agentId && lead.status !== 'Converted' && lead.status !== 'Lost').length
  }
  if (view === 'followups') {
    return book.leads.filter(
      (lead) => lead.followUp && lead.followUp <= TODAY && lead.status !== 'Converted' && lead.status !== 'Lost',
    ).length
  }
  return 0
}

function NavCount({ views }: { views: View[] }) {
  const crm = useCrm()
  const count = views.reduce((sum, view) => sum + countFor(view, crm.book), 0)
  if (!count) return null
  return <span className="nav-count">{count}</span>
}

function HeaderActions() {
  const crm = useCrm()
  if (crm.view === 'leads' && allows(crm.user, 'leads.create')) {
    return (
      <>
        {allows(crm.user, 'leads.assign') ? (
          <button type="button" className="btn ghost" onClick={() => crm.distributeLeads()}>
            Distribute
          </button>
        ) : null}
        <button type="button" className="btn ghost" onClick={() => crm.openModal({ type: 'import' })}>
          Import
        </button>
        <button type="button" className="btn primary" onClick={() => crm.openModal({ type: 'lead' })}>
          New lead
        </button>
      </>
    )
  }
  if (crm.view === 'quotes' && allows(crm.user, 'quotes.manage') && deskKind(crm.user) !== 'org') {
    return (
      <button type="button" className="btn primary" onClick={() => crm.openModal({ type: 'quote' })}>
        New quotation
      </button>
    )
  }
  if (crm.view === 'premiums' && (allows(crm.user, 'payments.record') || allows(crm.user, 'payments.reconcile'))) {
    return (
      <button type="button" className="btn primary" onClick={() => crm.openModal({ type: 'payment' })}>
        Record premium
      </button>
    )
  }
  if (crm.view === 'tickets' && allows(crm.user, 'tickets.manage')) {
    return (
      <button type="button" className="btn primary" onClick={() => crm.openModal({ type: 'ticket' })}>
        New ticket
      </button>
    )
  }
  if (crm.view === 'claims' && allows(crm.user, 'claims.register')) {
    return (
      <button type="button" className="btn primary" onClick={() => crm.openModal({ type: 'claim' })}>
        Register claim
      </button>
    )
  }
  if (crm.view === 'team' && allows(crm.user, 'users.manage')) {
    return (
      <button type="button" className="btn primary" onClick={() => crm.openModal({ type: 'agent' })}>
        Add agent
      </button>
    )
  }
  return null
}

function View() {
  const crm = useCrm()
  switch (crm.view) {
    case 'desk':
      return <Desk />
    case 'leads':
      if (deskKind(crm.user) === 'sales') return <Assign />
      if (deskKind(crm.user) === 'org') return <AllRecords />
      return <Leads />
    case 'customers':
      if (deskKind(crm.user) === 'claims') return <PendingDocs />
      if (deskKind(crm.user) === 'org') return <LeadRules />
      return <Customers />
    case 'quotes':
      return deskKind(crm.user) === 'org' ? <Settings /> : <Quotes />
    case 'proposals':
      return deskKind(crm.user) === 'org' ? <AdminProposals /> : <Proposals />
    case 'policies':
      if (deskKind(crm.user) === 'claims') return <RegisterClaim />
      return deskKind(crm.user) === 'org' ? <AdminPolicies /> : <Policies />
    case 'premiums':
      return deskKind(crm.user) === 'org' ? <PaymentsCommissions /> : <Premiums />
    case 'claims':
      return deskKind(crm.user) === 'claims' ? <ClaimsQueue /> : <Claims />
    case 'renewals':
      return <Renewals />
    case 'tickets':
      return <Tickets />
    case 'team':
      return deskKind(crm.user) === 'org' ? <Employees /> : <Team />
    case 'followups':
      return deskKind(crm.user) === 'sales' ? <Pipeline /> : <FollowUps />
    case 'reports':
      return deskKind(crm.user) === 'claims' ? <ClaimsReport /> : <Reports />
  }
}
