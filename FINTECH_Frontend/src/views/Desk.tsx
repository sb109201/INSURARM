import { allows, deskKind } from '../access.ts'
import { formatLong, greeting, inr, inrCompact, matches, TODAY } from '../format.ts'
import { names } from '../names.ts'
import { claimOpen, metrics } from '../rules.ts'
import { useCrm } from '../store.tsx'
import { Badge, LinePill } from '../ui.tsx'
import { Leaderboard } from './Leaderboard.tsx'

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
  const maxLine = Math.max(...stats.byLine.map((row) => row.premium), 1)
  const agents = stats.byAgent
  const maxAgent = Math.max(...agents.map((row) => row.premium), 1)
  const claims = crm.book.claims
    .filter((claim) => claimOpen(claim.status))
    .filter((claim) =>
      matches(crm.query, [claim.number, claim.peril, who.customer(claim.customerId), claim.status]),
    )
  const followUps = stats.followUps.filter((lead) =>
    matches(crm.query, [lead.name, lead.city, lead.line, lead.requirement]),
  )

  return (
    <div className="stack">
      <p className="date-line">
        {greeting()}. {formatLong(TODAY)}.
      </p>
      <div className="strip">
        <span>{stats.customers} customers</span>
        <span>{stats.activePolicies} active policies</span>
        <span>{stats.ready.length} ready to issue</span>
        <span>{followUps.length} follow-ups due</span>
      </div>
      <section className="stats">
        <article className="stat">
          <span>In-force premium</span>
          <strong>{inrCompact(stats.premiumInForce)}</strong>
          <em>Annual premium on active policies</em>
        </article>
        <article className="stat">
          <span>Premium received</span>
          <strong>{inrCompact(stats.collected)}</strong>
          <em>Receipts on file. Issuance is separate.</em>
        </article>
        <article className="stat">
          <span>Outstanding</span>
          <strong>{inrCompact(stats.outstanding)}</strong>
          <em>Due and overdue instalments</em>
        </article>
        <article className="stat">
          <span>Open claim reserve</span>
          <strong>{inrCompact(stats.reserve)}</strong>
          <em>
            {stats.openClaims} open {stats.openClaims === 1 ? 'file' : 'files'}
          </em>
        </article>
      </section>

      <section className="windows">
        <button type="button" className="window" onClick={() => crm.setView('renewals')}>
          <b>{stats.windows[30]}</b>
          <span>30-day calls</span>
        </button>
        <button type="button" className="window" onClick={() => crm.setView('renewals')}>
          <b>{stats.windows[15]}</b>
          <span>15-day calls</span>
        </button>
        <button type="button" className="window warn" onClick={() => crm.setView('renewals')}>
          <b>{stats.windows[7]}</b>
          <span>7-day calls</span>
        </button>
        <button type="button" className="window" onClick={() => crm.setView('renewals')}>
          <b>{stats.renewalRate === null ? '—' : `${Math.round(stats.renewalRate * 100)}%`}</b>
          <span>Renewal conversion</span>
        </button>
        <button type="button" className="window" onClick={() => crm.setView('policies')}>
          <b>{stats.ready.length}</b>
          <span>Ready to issue</span>
        </button>
      </section>

      <div className="split">
        <section className="panel">
          <header className="panel-head">
            <h2>Follow-ups due</h2>
            <button type="button" className="btn ghost tiny" onClick={() => crm.setView('leads')}>
              Pipeline
            </button>
          </header>
          {followUps.length === 0 ? (
            <p className="quiet">Nothing due today.</p>
          ) : (
            <ul className="plain">
              {followUps.map((lead) => (
                <li key={lead.id}>
                  <button type="button" className="link-row" onClick={() => crm.openFocus({ type: 'lead', id: lead.id })}>
                    <span>
                      <strong>{lead.name}</strong>
                      <small>
                        {lead.city} · {who.agent(lead.agentId)}
                      </small>
                    </span>
                    <LinePill line={lead.line} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel">
          <header className="panel-head">
            <h2>Open claims</h2>
            <button type="button" className="btn ghost tiny" onClick={() => crm.setView('claims')}>
              Register
            </button>
          </header>
          {claims.length === 0 ? (
            <p className="quiet">No open claims in this book.</p>
          ) : (
            <ul className="plain">
              {claims.slice(0, 5).map((claim) => (
                <li key={claim.id}>
                  <button type="button" className="link-row" onClick={() => crm.openFocus({ type: 'claim', id: claim.id })}>
                    <span>
                      <strong>{claim.number}</strong>
                      <small>
                        {who.customer(claim.customerId)} · {inr(claim.amount)}
                      </small>
                    </span>
                    <Badge value={claim.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="split">
        <section className="panel">
          <header className="panel-head">
            <h2>Premium by line</h2>
            <span className="quiet">Active policies</span>
          </header>
          <div className="bars">
            {stats.byLine.map((row) => (
              <div className="bar-row" key={row.line}>
                <LinePill line={row.line} />
                <div className="track">
                  <span style={{ width: `${(row.premium / maxLine) * 100}%` }} />
                </div>
                <b>{inrCompact(row.premium)}</b>
              </div>
            ))}
          </div>
        </section>
        <section className="panel">
          <header className="panel-head">
            <h2>Agent book</h2>
          </header>
          <div className="bars">
            {agents.map((row) => (
              <div className="bar-row" key={row.agentId}>
                <span className="agent-name">{row.name}</span>
                <div className="track">
                  <span style={{ width: `${(row.premium / maxAgent) * 100}%` }} />
                </div>
                <b>{inrCompact(row.premium)}</b>
              </div>
            ))}
          </div>
        </section>
      </div>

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

function ClaimsDesk() {
  const crm = useCrm()
  const who = names(crm.data)
  const open = crm.book.claims.filter((claim) => claimOpen(claim.status))
  const reserve = open.reduce((sum, claim) => sum + claim.amount, 0)
  const approved = crm.book.claims.filter((claim) => claim.status === 'Approved')
  const settled = crm.book.claims.filter((claim) => claim.status === 'Settled')
  return (
    <div className="stack">
      <p className="date-line">
        {greeting()}. {formatLong(TODAY)}.
      </p>
      <section className="stats">
        <article className="stat">
          <span>Open files</span>
          <strong>{open.length}</strong>
          <em>Not settled or rejected</em>
        </article>
        <article className="stat">
          <span>Reserve</span>
          <strong>{inrCompact(reserve)}</strong>
          <em>Estimated amount still open</em>
        </article>
        <article className="stat">
          <span>Approved</span>
          <strong>{approved.length}</strong>
          <em>Waiting for settlement</em>
        </article>
        <article className="stat">
          <span>Settled</span>
          <strong>{settled.length}</strong>
          <em>Closed with a paid amount</em>
        </article>
      </section>
      <section className="panel">
        <header className="panel-head">
          <h2>Queue</h2>
          <button type="button" className="btn ghost tiny" onClick={() => crm.setView('claims')}>
            All claims
          </button>
        </header>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Claim</th>
                <th>Customer</th>
                <th>Loss</th>
                <th>Status</th>
                <th className="money">Estimate</th>
              </tr>
            </thead>
            <tbody>
              {open.map((claim) => (
                <tr key={claim.id} onClick={() => crm.openFocus({ type: 'claim', id: claim.id })}>
                  <td>{claim.number}</td>
                  <td>{who.customer(claim.customerId)}</td>
                  <td>{claim.peril}</td>
                  <td>
                    <Badge value={claim.status} />
                  </td>
                  <td className="money">{inr(claim.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

function SalesDesk() {
  const crm = useCrm()
  const who = names(crm.data)
  const openLeads = crm.book.leads.filter((lead) => lead.status !== 'Converted' && lead.status !== 'Lost')
  const uncontacted = openLeads.filter((lead) => lead.status === 'New')
  const late = openLeads.filter((lead) => lead.followUp && lead.followUp <= TODAY)
  const lost = crm.book.leads.filter((lead) => lead.status === 'Lost')
  return (
    <div className="stack">
      <p className="date-line">
        {greeting()}. {formatLong(TODAY)}.
      </p>
      <section className="stats">
        <article className="stat">
          <span>Open leads</span>
          <strong>{openLeads.length}</strong>
          <em>Not converted or lost</em>
        </article>
        <article className="stat">
          <span>Uncontacted</span>
          <strong>{uncontacted.length}</strong>
          <em>Still marked new</em>
        </article>
        <article className="stat">
          <span>Follow-ups due</span>
          <strong>{late.length}</strong>
          <em>Due today or earlier</em>
        </article>
        <article className="stat">
          <span>Lost</span>
          <strong>{lost.length}</strong>
          <em>Closed without a sale</em>
        </article>
      </section>
      <Leaderboard data={crm.data} />
      <section className="panel">
        <header className="panel-head">
          <h2>Needs a call</h2>
          <button type="button" className="btn ghost tiny" onClick={() => crm.setView('leads')}>
            All leads
          </button>
        </header>
        {late.length === 0 ? <p className="quiet">No overdue follow-ups.</p> : null}
        <ul className="plain">
          {late.map((lead) => (
            <li key={lead.id}>
              <button type="button" className="text-btn" onClick={() => crm.openFocus({ type: 'lead', id: lead.id })}>
                {lead.name}
              </button>
              <small>
                {who.agent(lead.agentId)} · {lead.line}
              </small>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function AgentDesk() {
  const crm = useCrm()
  const followUps = crm.book.leads.filter(
    (lead) => lead.followUp && lead.followUp <= TODAY && lead.status !== 'Converted' && lead.status !== 'Lost',
  )
  const pending = crm.book.proposals.filter((proposal) => proposal.status !== 'Policy issued' && proposal.status !== 'Rejected')
  const renewals = crm.book.reminders.filter((reminder) => reminder.status === 'Open' && reminder.window === 7)
  const commission = crm.book.commissions.reduce((sum, line) => sum + line.amount, 0)
  return (
    <div className="stack">
      <p className="date-line">
        {greeting()}. {formatLong(TODAY)}.
      </p>
      <section className="stats">
        <article className="stat">
          <span>My leads</span>
          <strong>{crm.book.leads.filter((lead) => lead.status !== 'Converted' && lead.status !== 'Lost').length}</strong>
          <em>Still open</em>
        </article>
        <article className="stat">
          <span>Follow-ups</span>
          <strong>{followUps.length}</strong>
          <em>Due today or earlier</em>
        </article>
        <article className="stat">
          <span>Proposals</span>
          <strong>{pending.length}</strong>
          <em>Waiting on policy operations or the insurer</em>
        </article>
        <article className="stat">
          <span>Commission</span>
          <strong>{inrCompact(commission)}</strong>
          <em>Accrued, payable, and paid on your policies</em>
        </article>
      </section>
      <section className="panel">
        <header className="panel-head">
          <h2>Today</h2>
          <span className="quiet">{renewals.length} policies inside 7 days</span>
        </header>
        {followUps.length === 0 ? <p className="quiet">No follow-up is due.</p> : null}
        <ul className="plain">
          {followUps.map((lead) => (
            <li key={lead.id}>
              <button type="button" className="text-btn" onClick={() => crm.openFocus({ type: 'lead', id: lead.id })}>
                {lead.name}
              </button>
              <small>{lead.line}</small>
            </li>
          ))}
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
        <article className="stat">
          <span>Open proposals</span>
          <strong>{waiting.length}</strong>
          <em>Not issued or rejected</em>
        </article>
        <article className="stat">
          <span>Document check</span>
          <strong>{waiting.filter((proposal) => proposal.status === 'Document check' || proposal.status === 'More information').length}</strong>
          <em>Waiting on papers</em>
        </article>
        <article className="stat">
          <span>With the insurer</span>
          <strong>{waiting.filter((proposal) => proposal.status === 'Insurer review' || proposal.status === 'Submitted').length}</strong>
          <em>The insurer decides the risk</em>
        </article>
        <article className="stat">
          <span>Ready to record</span>
          <strong>{waiting.filter((proposal) => proposal.status === 'Approved').length}</strong>
          <em>Accepted, not yet a policy</em>
        </article>
      </section>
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
        <article className="stat">
          <span>Open tickets</span>
          <strong>{open.length}</strong>
          <em>Not resolved</em>
        </article>
        <article className="stat">
          <span>Renewal calls</span>
          <strong>{calls.length}</strong>
          <em>Policies inside 7 days</em>
        </article>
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
