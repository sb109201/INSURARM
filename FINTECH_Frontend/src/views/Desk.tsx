import { allows, deskKind } from '../access.ts'
import { daysUntil, formatLong, greeting, inrCompact, pct, TODAY } from '../format.ts'
import { names } from '../names.ts'
import { claimOpen, metrics } from '../rules.ts'
import { useCrm } from '../store.tsx'
import { PROPOSAL_STATUSES } from '../types.ts'
import { Badge, Meter, StepTrack, targetTone } from '../ui.tsx'
import type { ProgressTone } from '../ui.tsx'
import { KycReview } from './ClaimWork.tsx'

export function Desk() {
  const crm = useCrm()
  const kind = deskKind(crm.user)
  if (kind === 'sales') return <SalesDesk />
  if (kind === 'agent') return <AgentDesk />
  if (kind === 'ops') return <OpsDesk />
  if (kind === 'claims') return <ClaimsDesk />
  if (kind === 'support') return <SupportDesk />
  return <OrgDesk />
}

function OrgDesk() {
  const crm = useCrm()
  const stats = metrics(crm.book)
  const who = names(crm.data)
  const leads = crm.book.leads
  const claims = crm.book.claims.filter((claim) => claimOpen(claim.status))
  const renewalsDue = crm.book.policies.filter(
    (policy) => policy.status === 'Active' && daysUntil(policy.end) >= 0 && daysUntil(policy.end) <= 30,
  )
  const toCheck = crm.book.proposals.filter((proposal) => proposal.status !== 'Policy issued' && proposal.status !== 'Rejected')
  const target = crm.data.agents.filter((agent) => agent.active).reduce((sum, agent) => sum + agent.target, 0)
  const contacted = leads.filter((lead) => lead.status !== 'New').length
  const quoted = leads.filter((lead) => lead.status === 'Quoted' || lead.status === 'Converted').length
  const proposed = leads.filter((lead) =>
    crm.book.proposals.some(
      (proposal) => proposal.leadId === lead.id || (lead.customerId !== undefined && proposal.customerId === lead.customerId),
    ),
  ).length
  const policiesWon = leads.filter((lead) => lead.status === 'Converted').length
  const funnel = [
    { label: 'Leads', count: leads.length },
    { label: 'Contacted', count: contacted },
    { label: 'Quoted', count: quoted },
    { label: 'Proposal', count: proposed },
    { label: 'Policy', count: policiesWon },
  ]
  const renewed = crm.book.reminders.filter((reminder) => reminder.window === 30 && reminder.status === 'Renewed').length
  const lapsed = crm.book.reminders.filter((reminder) => reminder.window === 30 && reminder.status === 'Lapsed').length
  const renewalClosed = renewed + lapsed
  const cards = [
    { label: 'Total leads', value: String(leads.length), note: 'On the book', view: 'leads' as const, preset: 'leads:all' },
    { label: 'Active policies', value: String(stats.activePolicies), note: 'In force', view: 'policies' as const, preset: 'policies:active' },
    { label: 'Premium collected', value: inrCompact(stats.collected), note: 'Payments marked paid', view: 'premiums' as const, preset: 'payments:paid' },
    { label: 'Open claims', value: String(claims.length), note: `Reserve ${inrCompact(stats.reserve)}`, view: 'claims' as const, preset: 'claims:open' },
    { label: 'Renewals due', value: String(renewalsDue.length), note: 'Expiring within 30 days', view: 'renewals' as const, preset: 'renewals:30' },
    { label: 'Proposals to check', value: String(toCheck.length), note: 'Waiting on admin', view: 'proposals' as const, preset: 'proposals:check' },
  ]
  const premiumTone = targetTone(stats.premiumInForce, target)
  return (
    <div className="stack">
      <p className="date-line">
        {greeting()}. {formatLong(TODAY)}.
      </p>
      <section className="stats six">
        {cards.map((card) => (
          <button key={card.label} type="button" className="stat" onClick={() => crm.openList(card.view, card.preset)}>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
            <em>{card.note}</em>
          </button>
        ))}
      </section>
      <section className="panel">
        <header className="panel-head">
          <h2>Progress</h2>
        </header>
        <ul className="bars">
          <Meter
            label="Agency premium target"
            done={stats.premiumInForce}
            goal={target}
            text={`${inrCompact(stats.premiumInForce)} of ${inrCompact(target)}`}
            tone={premiumTone}
          />
        </ul>
        <StepTrack
          label="Lead to policy"
          steps={funnel.map((step) => ({
            id: step.label,
            text: `${step.label} · ${step.count}`,
            tone: (step.label === 'Policy' ? (step.count > 0 ? 'done' : 'none') : step.count > 0 ? 'progress' : 'none') as ProgressTone,
          }))}
        />
        <StepTrack
          label="Proposal stages"
          steps={PROPOSAL_STATUSES.map((status) => {
            const count = crm.book.proposals.filter((proposal) => proposal.status === status).length
            const tone: ProgressTone =
              count === 0 ? 'none' : status === 'Rejected' ? 'rejected' : status === 'Policy issued' ? 'done' : status === 'Approved' ? 'soon' : 'progress'
            return { id: status, text: `${status} · ${count}`, tone }
          })}
        />
        <p className="quiet">
          Renewal rate {renewalClosed > 0 ? `${pct(renewed / renewalClosed)} · ${renewed} of ${renewalClosed}` : 'has no closed window yet'}.
        </p>
      </section>
      {allows(crm.user, 'users.manage') && crm.book.audits.length > 0 ? (
        <section className="panel">
          <header className="panel-head">
            <h2>Audit</h2>
            <span className="quiet">Sensitive changes on this desk</span>
          </header>
          <ul className="plain audit">
            {crm.book.audits.slice(0, 6).map((entry) => (
              <li key={entry.id}>
                <span>
                  <strong>{entry.action}</strong>
                  <small>
                    {entry.detail} · {who.user(entry.actorId)}
                  </small>
                </span>
                <time>{entry.at.replace('T', ' ')}</time>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

const CLOSE_TARGET_DAYS = 30

function claimAge(filed: string) {
  return Math.max(0, -daysUntil(filed))
}

function ClaimsDesk() {
  const crm = useCrm()
  const month = TODAY.slice(0, 7)
  const claims = crm.book.claims
  const fresh = claims.filter((claim) => claim.status === 'Initiated')
  const docs = claims.filter((claim) => claim.status === 'Documents pending')
  const review = claims.filter((claim) => claim.status === 'Under review' || claim.status === 'Submitted to insurer')
  const overdue = claims.filter((claim) => claimOpen(claim.status) && claimAge(claim.filed) > 14)
  const settledMonth = claims.filter((claim) => claim.status === 'Settled' && claim.filed.startsWith(month))
  const openDocs = claims.filter((claim) => claimOpen(claim.status))
  const received = openDocs.reduce((sum, claim) => sum + claim.docs.filter((doc) => doc.received).length, 0)
  const expected = openDocs.reduce((sum, claim) => sum + claim.docs.length, 0)
  const closed = claims.filter((claim) => claim.status === 'Settled' || claim.status === 'Rejected' || claim.status === 'Closed')
  const onTime = closed.filter((claim) => claimAge(claim.filed) <= CLOSE_TARGET_DAYS)
  const stages = [
    { label: 'Registered', count: fresh.length },
    { label: 'Documents', count: docs.length },
    { label: 'Review', count: review.length },
    { label: 'Decision', count: claims.filter((claim) => claim.status === 'Approved' || claim.status === 'Rejected').length },
    { label: 'Settled', count: claims.filter((claim) => claim.status === 'Settled' || claim.status === 'Closed').length },
  ]
  const cards = [
    { label: 'New claims', value: String(fresh.length), note: 'Just registered', view: 'claims' as const, preset: 'claims:new' },
    { label: 'Documents pending', value: String(docs.length), note: 'Waiting on papers', view: 'customers' as const, preset: 'claims:docs' },
    { label: 'Under review', value: String(review.length), note: 'With the insurer', view: 'claims' as const, preset: 'claims:review' },
    { label: 'Overdue', value: String(overdue.length), note: 'Open more than 14 days', view: 'claims' as const, preset: 'claims:overdue' },
    { label: 'Settled this month', value: String(settledMonth.length), note: 'Paid out this month', view: 'claims' as const, preset: 'claims:settled-month' },
  ]
  const docTone = targetTone(received, expected)
  const closeTone: ProgressTone = closed.length === 0 ? 'none' : onTime.length === closed.length ? 'done' : 'late'
  return (
    <div className="stack">
      <p className="date-line">
        {greeting()}. {formatLong(TODAY)}.
      </p>
      <section className="stats five">
        {cards.map((card) => (
          <button key={card.label} type="button" className="stat" onClick={() => crm.openList(card.view, card.preset)}>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
            <em>{card.note}</em>
          </button>
        ))}
      </section>
      <section className="panel">
        <header className="panel-head">
          <h2>Progress</h2>
        </header>
        <ul className="bars">
          <Meter label="Documents" done={received} goal={expected} text={`${received} of ${expected}`} tone={docTone} />
          <Meter
            label={`Closed in ${CLOSE_TARGET_DAYS} days`}
            done={onTime.length}
            goal={closed.length}
            text={`${onTime.length} of ${closed.length}`}
            tone={closeTone}
          />
        </ul>
        <StepTrack
          label="Claim stages"
          steps={stages.map((stage) => {
            const rejected = claims.filter((claim) => claim.status === 'Rejected').length
            const approved = claims.filter((claim) => claim.status === 'Approved').length
            const tone: ProgressTone =
              stage.count === 0
                ? 'none'
                : stage.label === 'Settled'
                  ? 'done'
                  : stage.label === 'Decision' && rejected > 0 && approved === 0
                    ? 'rejected'
                    : 'progress'
            return { id: stage.label, text: `${stage.label} · ${stage.count}`, tone }
          })}
        />
      </section>
      <KycReview />
    </div>
  )
}

function SalesDesk() {
  const crm = useCrm()
  const open = crm.book.leads.filter((lead) => lead.status !== 'Converted' && lead.status !== 'Lost')
  const unassigned = open.filter((lead) => !lead.agentId)
  const today = open.filter((lead) => lead.followUp === TODAY)
  const allLeads = crm.book.leads.length
  const converted = crm.book.leads.filter((lead) => lead.status === 'Converted').length
  const conversion = allLeads > 0 ? Math.round((converted / allLeads) * 100) : 0
  const sold = crm.book.policies
    .filter((policy) => policy.status === 'Active')
    .reduce((sum, policy) => sum + policy.premium, 0)
  const agents = crm.data.agents.filter((agent) => agent.active)
  const target = agents.reduce((sum, agent) => sum + agent.target, 0)
  const atRisk = crm.book.policies.filter(
    (policy) => policy.status === 'Active' && daysUntil(policy.end) >= 0 && daysUntil(policy.end) <= 7,
  )
  const cards = [
    { label: 'Unassigned leads', value: String(unassigned.length), note: 'Waiting for an agent', view: 'leads' as const, preset: 'leads:unassigned' },
    { label: 'Team calls today', value: String(today.length), note: 'Follow-ups booked for today', view: 'followups' as const, preset: 'pipeline:today' },
    { label: 'Conversion rate', value: `${conversion}%`, note: `${converted} converted of ${allLeads} leads`, view: 'followups' as const, preset: 'pipeline:converted' },
    { label: 'Team premium', value: inrCompact(sold), note: target ? `Target ${inrCompact(target)}` : 'In force', view: 'team' as const, preset: 'team:targets' },
    { label: 'Renewals at risk', value: String(atRisk.length), note: 'Expiring within 7 days', view: 'renewals' as const, preset: 'renewals:risk' },
  ]
  const bars = [
    { label: 'Team premium target', done: sold, goal: target, text: `${inrCompact(sold)} of ${inrCompact(target)}` },
    ...agents.map((agent) => {
      const premium = crm.book.policies
        .filter((policy) => policy.agentId === agent.id && policy.status === 'Active')
        .reduce((sum, policy) => sum + policy.premium, 0)
      return { label: agent.name, done: premium, goal: agent.target, text: `${inrCompact(premium)} of ${inrCompact(agent.target)}` }
    }),
  ]
  return (
    <div className="stack">
      <p className="date-line">
        {greeting()}. {formatLong(TODAY)}.
      </p>
      <section className="stats five">
        {cards.map((card) => (
          <button key={card.label} type="button" className="stat" onClick={() => crm.openList(card.view, card.preset)}>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
            <em>{card.note}</em>
          </button>
        ))}
      </section>
      <section className="panel">
        <header className="panel-head">
          <h2>Targets</h2>
        </header>
        <ul className="bars">
          {bars.map((bar) => (
            <Meter key={bar.label} label={bar.label} done={bar.done} goal={bar.goal} text={bar.text} tone={targetTone(bar.done, bar.goal)} />
          ))}
        </ul>
      </section>
    </div>
  )
}

function AgentDesk() {
  const crm = useCrm()
  const open = crm.book.leads.filter((lead) => lead.status !== 'Converted' && lead.status !== 'Lost')
  const toCall = open.filter((lead) => lead.followUp === TODAY || (lead.status === 'New' && !lead.followUp))
  const followDue = open.filter((lead) => lead.followUp && lead.followUp <= TODAY)
  const quotesWaiting = crm.book.quotations.filter((quote) => quote.status === 'Sent')
  const renewals = crm.book.policies.filter(
    (policy) => policy.status === 'Active' && daysUntil(policy.end) >= 0 && daysUntil(policy.end) <= 30,
  )
  const month = TODAY.slice(0, 7)
  const sold = crm.book.payments
    .filter((payment) => payment.status === 'Paid' && payment.paidOn?.startsWith(month))
    .reduce((sum, payment) => sum + payment.amount, 0)
  const agent = crm.data.agents.find((item) => item.id === crm.user.agentId)
  const monthTarget = Math.round((agent?.target ?? 0) / 12)
  const callsDone = crm.book.activities.filter(
    (item) => item.kind === 'Call' && item.at.startsWith(TODAY) && item.agentId === crm.user.agentId,
  ).length
  const callTarget = Math.max(toCall.length, callsDone)
  const followDone = followDue.filter((lead) =>
    crm.book.activities.some((item) => item.entity === 'lead' && item.entityId === lead.id && item.at.startsWith(TODAY)),
  ).length
  const followLate = followDue.some(
    (lead) => lead.followUp! < TODAY && !crm.book.activities.some((item) => item.entity === 'lead' && item.entityId === lead.id && item.at.startsWith(TODAY)),
  )
  const cards = [
    { label: 'Leads to call today', value: String(toCall.length), note: 'New leads and callbacks booked for today', view: 'leads' as const, preset: 'leads:call-today' },
    { label: 'Follow-ups due', value: String(followDue.length), note: 'Today and overdue', view: 'followups' as const, preset: 'followups:due' },
    { label: 'Quotes awaiting reply', value: String(quotesWaiting.length), note: 'Sent, not yet accepted', view: 'quotes' as const, preset: 'quotes:sent' },
    { label: 'Renewals in 30 days', value: String(renewals.length), note: 'Policies expiring inside a month', view: 'renewals' as const, preset: 'renewals:30' },
    { label: 'Premium sold this month', value: inrCompact(sold), note: monthTarget ? `Of ${inrCompact(monthTarget)} this month` : 'This month', view: 'reports' as const, preset: 'payments:month' },
  ]
  const callTone = targetTone(callsDone, callTarget, callsDone < callTarget ? 'soon' : undefined)
  const followTone = targetTone(followDone, followDue.length, followDone < followDue.length ? (followLate ? 'late' : 'soon') : undefined)
  return (
    <div className="stack">
      <p className="date-line">
        {greeting()}. {formatLong(TODAY)}.
      </p>
      <section className="stats five">
        {cards.map((card) => (
          <button key={card.label} type="button" className="stat" onClick={() => crm.openList(card.view, card.preset)}>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
            <em>{card.note}</em>
          </button>
        ))}
      </section>
      <section className="panel">
        <header className="panel-head">
          <h2>Today</h2>
        </header>
        <ul className="bars">
          <Meter label="Calls today" done={callsDone} goal={callTarget} text={`${callsDone} of ${callTarget}`} tone={callTone} />
          <Meter label="Follow-ups done" done={followDone} goal={followDue.length} text={`${followDone} of ${followDue.length}`} tone={followTone} />
          <Meter label="Monthly premium target" done={sold} goal={monthTarget} text={`${inrCompact(sold)} of ${inrCompact(monthTarget)}`} tone={targetTone(sold, monthTarget)} />
        </ul>
      </section>
    </div>
  )
}

function OpsDesk() {
  const crm = useCrm()
  const who = names(crm.data)
  const waiting = crm.book.proposals.filter((proposal) => proposal.status !== 'Policy issued' && proposal.status !== 'Rejected')
  return (
    <div className="stack">
      <p className="date-line">
        {greeting()}. {formatLong(TODAY)}.
      </p>
      <section className="stats">
        {[
          { label: 'Open proposals', value: waiting.length, note: 'Not issued or rejected', preset: 'proposals:check' },
          {
            label: 'Document check',
            value: waiting.filter((proposal) => proposal.status === 'Document check' || proposal.status === 'More information').length,
            note: 'Waiting on papers',
            preset: 'proposals:papers',
          },
          {
            label: 'With the insurer',
            value: waiting.filter((proposal) => proposal.status === 'Insurer review' || proposal.status === 'Submitted').length,
            note: 'The insurer decides the risk',
            preset: 'proposals:insurer',
          },
          {
            label: 'Ready to record',
            value: waiting.filter((proposal) => proposal.status === 'Approved').length,
            note: 'Accepted, not yet a policy',
            preset: 'proposals:approved',
          },
        ].map((card) => (
          <button key={card.label} type="button" className="stat" onClick={() => crm.openList('proposals', card.preset)}>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
            <em>{card.note}</em>
          </button>
        ))}
      </section>
      <StepTrack
        label="Proposal stages"
        steps={PROPOSAL_STATUSES.map((status) => {
          const count = crm.book.proposals.filter((proposal) => proposal.status === status).length
          const tone: ProgressTone =
            count === 0 ? 'none' : status === 'Rejected' ? 'rejected' : status === 'Policy issued' ? 'done' : status === 'Approved' ? 'soon' : 'progress'
          return { id: status, text: `${status} · ${count}`, tone }
        })}
      />
      <section className="panel">
        <header className="panel-head">
          <h2>Proposal queue</h2>
          <button type="button" className="btn ghost tiny" onClick={() => crm.setView('proposals')}>
            All proposals
          </button>
        </header>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>For</th>
                <th>Status</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {waiting.map((proposal) => {
                const person =
                  (proposal.customerId ? who.customer(proposal.customerId) : '') ||
                  crm.data.leads.find((lead) => lead.id === proposal.leadId)?.name ||
                  'Prospect'
                return (
                  <tr key={proposal.id} onClick={() => crm.setView('proposals')}>
                    <td>{person}</td>
                    <td>
                      <Badge value={proposal.status} />
                    </td>
                    <td>{proposal.note}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

function SupportDesk() {
  const crm = useCrm()
  const who = names(crm.data)
  const open = crm.book.tickets.filter((ticket) => ticket.status !== 'Resolved')
  const calls = crm.book.reminders.filter((reminder) => reminder.status === 'Open' && reminder.window === 7)
  return (
    <div className="stack">
      <p className="date-line">
        {greeting()}. {formatLong(TODAY)}.
      </p>
      <section className="stats">
        <button type="button" className="stat" onClick={() => crm.openList('tickets', 'tickets:open')}>
          <span>Open tickets</span>
          <strong>{open.length}</strong>
          <em>Not resolved</em>
        </button>
        <button type="button" className="stat" onClick={() => crm.openList('renewals', 'renewals:risk')}>
          <span>Renewal calls</span>
          <strong>{calls.length}</strong>
          <em>Policies inside 7 days</em>
        </button>
      </section>
      <section className="panel">
        <header className="panel-head">
          <h2>Queue</h2>
          <button type="button" className="btn ghost tiny" onClick={() => crm.setView('tickets')}>
            All tickets
          </button>
        </header>
        <ul className="plain">
          {open.map((ticket) => (
            <li key={ticket.id}>
              <span>
                <strong>
                  {ticket.number} · {who.customer(ticket.customerId)}
                </strong>
                <small>
                  {ticket.subject} · {ticket.department}
                </small>
              </span>
              <Badge value={ticket.status} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
