import { useState } from 'react'
import type { FormEvent } from 'react'
import { allows } from '../access.ts'
import { TODAY, daysUntil, formatDate, formatWhen, inr, matches } from '../format.ts'
import { ClaimForm } from '../forms.tsx'
import { names } from '../names.ts'
import { claimOpen, nextClaimStatuses } from '../rules.ts'
import { useCrm } from '../store.tsx'
import { ACTIVITY_KINDS } from '../types.ts'
import type { ActivityKind, ClaimStatus, Line } from '../types.ts'
import { CLAIM_STATUSES, LINES } from '../types.ts'
import { Badge, Field, LinePill, PROGRESS_LABEL } from '../ui.tsx'
import type { ProgressTone } from '../ui.tsx'
import { kycLink, openWhatsApp, whatsappClaimDocs, whatsappKycDecision } from '../whatsapp.ts'

function claimStepLabel(status: ClaimStatus) {
  switch (status) {
    case 'Documents pending':
      return 'Ask for documents'
    case 'Submitted to insurer':
      return 'Submit to insurer'
    case 'Under review':
      return 'Mark under review'
    case 'Approved':
      return 'Approve'
    case 'Rejected':
      return 'Reject'
    case 'Settled':
      return 'Mark settled'
    default:
      return status
  }
}

export function KycReview() {
  const crm = useCrm()
  const who = names(crm.data)
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const people = [
    ...crm.book.customers
      .filter((customer) => customer.kyc === 'Submitted')
      .map((customer) => ({
        type: 'customer' as const,
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        agentId: customer.agentId,
        doc: customer.govId,
      })),
    ...crm.book.leads
      .filter((lead) => lead.kyc === 'Submitted')
      .map((lead) => ({
        type: 'lead' as const,
        id: lead.id,
        name: lead.name,
        phone: lead.phone,
        agentId: lead.agentId,
        doc: lead.govId,
      })),
  ].filter((person) => matches(crm.query, [person.name, person.doc?.kind, person.doc?.fileName, who.agent(person.agentId)]))

  function sendBack(person: (typeof people)[number], decision: 'Rejected' | 'On hold') {
    const reason = (reasons[person.id] ?? '').trim()
    if (reason.length < 3) return
    crm.decideKyc({ type: person.type, id: person.id }, decision, reason)
    const url = whatsappKycDecision(person.phone, person.name, kycLink(person.type, person.id), decision, reason)
    if (url) openWhatsApp(url)
  }

  return (
    <section className="panel">
      <header className="panel-head">
        <h2>KYC to check</h2>
        <span className="quiet">{people.length} waiting</span>
      </header>
      {people.length === 0 ? <p className="quiet">No forms waiting. A form appears here after the customer submits the WhatsApp link.</p> : null}
      <ul className="plain">
        {people.map((person) => (
          <li key={person.id}>
            <div className="stack">
              <span>
                <strong>{person.name}</strong>
                <small>
                  {who.agent(person.agentId)}
                  {person.doc ? ` · ${person.doc.kind} · ${person.doc.fileName}` : ''}
                </small>
              </span>
              <Field label="Reason if not approved">
                <input
                  value={reasons[person.id] ?? ''}
                  onChange={(event) => setReasons((current) => ({ ...current, [person.id]: event.target.value }))}
                />
              </Field>
              <div className="actions-cell">
                <button type="button" className="btn primary tiny" onClick={() => crm.decideKyc({ type: person.type, id: person.id }, 'Verified', '')}>
                  Approve
                </button>
                <button type="button" className="btn danger tiny" onClick={() => sendBack(person, 'Rejected')}>
                  Reject
                </button>
                <button type="button" className="btn tiny" onClick={() => sendBack(person, 'On hold')}>
                  Put on hold
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function claimAge(filed: string) {
  return Math.max(0, -daysUntil(filed))
}

export function ClaimsQueue() {
  const crm = useCrm()
  const who = names(crm.data)
  const [status, setStatus] = useState(
    crm.preset === 'claims:new' ? 'Initiated' : crm.preset === 'claims:review' ? 'review' : crm.preset === 'claims:settled-month' ? 'settled-month' : 'All',
  )
  const [type, setType] = useState<'All' | Line>('All')
  const [insurer, setInsurer] = useState('All')
  const [age, setAge] = useState(crm.preset === 'claims:overdue' ? 'overdue' : 'All')
  if (crm.focus?.type === 'claim') {
    return (
      <div className="stack">
        <button type="button" className="btn ghost tiny" onClick={crm.closeFocus}>
          Back to queue
        </button>
        <ClaimDetail />
      </div>
    )
  }
  const rows = crm.book.claims
    .map((claim) => {
      const policy = crm.data.policies.find((item) => item.id === claim.policyId)
      return { claim, policy, age: claimAge(claim.filed) }
    })
    .filter((row) => {
      if (status === 'All') return true
      if (status === 'review') return row.claim.status === 'Under review' || row.claim.status === 'Submitted to insurer'
      if (status === 'settled-month') return row.claim.status === 'Settled' && row.claim.filed.startsWith(TODAY.slice(0, 7))
      return row.claim.status === status
    })
    .filter((row) => type === 'All' || row.policy?.line === type)
    .filter((row) => insurer === 'All' || row.policy?.insurerId === insurer)
    .filter((row) =>
      age === 'overdue'
        ? claimOpen(row.claim.status) && row.age > 14
        : age === '7'
          ? row.age <= 7
          : age === '30'
            ? row.age > 7 && row.age <= 30
            : age === '30+'
              ? row.age > 30
              : true,
    )
    .filter((row) =>
      matches(crm.query, [row.claim.number, row.claim.peril, row.claim.status, who.customer(row.claim.customerId), row.policy?.number, row.policy?.line]),
    )
    .sort((a, b) => b.age - a.age)

  return (
    <div className="stack">
      <div className="filters">
        <label className="filter-line">
          <span>Status</span>
          <select className="filter-select" value={status} onChange={(event) => setStatus(event.target.value as 'All' | ClaimStatus)}>
            <option value="All">All statuses</option>
            <option value="review">With the insurer</option>
            <option value="settled-month">Settled this month</option>
            {CLAIM_STATUSES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Type</span>
          <select className="filter-select" value={type} onChange={(event) => setType(event.target.value as 'All' | Line)}>
            <option value="All">All types</option>
            {LINES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Insurer</span>
          <select className="filter-select" value={insurer} onChange={(event) => setInsurer(event.target.value)}>
            <option value="All">All insurers</option>
            {crm.data.insurers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Age</span>
          <select className="filter-select" value={age} onChange={(event) => setAge(event.target.value)}>
            <option value="All">Any age</option>
            <option value="overdue">Overdue, open more than 14 days</option>
            <option value="7">Up to 7 days</option>
            <option value="30">8 to 30 days</option>
            <option value="30+">Over 30 days</option>
          </select>
        </label>
      </div>
      {rows.length === 0 ? (
        <p className="quiet panel pad">No claims in this filter.</p>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Claim no.</th>
                <th>Customer</th>
                <th>Policy no.</th>
                <th>Type</th>
                <th className="money">Amount</th>
                <th>Documents</th>
                <th>Status</th>
                <th>Age</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const got = row.claim.docs.filter((doc) => doc.received).length
                const total = row.claim.docs.length
                const docTone: ProgressTone = total === 0 ? 'none' : got >= total ? 'done' : 'progress'
                return (
                  <tr key={row.claim.id} onClick={() => crm.openFocus({ type: 'claim', id: row.claim.id })}>
                    <td>{row.claim.number}</td>
                    <td>{who.customer(row.claim.customerId)}</td>
                    <td>{row.policy?.number ?? '—'}</td>
                    <td>{row.policy ? <LinePill line={row.policy.line} /> : row.claim.peril}</td>
                    <td className="money">{inr(row.claim.amount)}</td>
                    <td>
                      <span className="track" aria-label={`${got} of ${total} documents, ${PROGRESS_LABEL[docTone]}`}>
                        <span className={`fill ${docTone}`} style={{ width: `${total > 0 ? Math.round((got / total) * 100) : 0}%` }} />
                      </span>
                      <small>
                        {got} of {total} · {PROGRESS_LABEL[docTone]}
                      </small>
                    </td>
                    <td>
                      <Badge value={row.claim.status} />
                    </td>
                    <td>{row.age === 0 ? 'Today' : `${row.age} days`}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function RegisterClaim() {
  const crm = useCrm()
  const who = names(crm.data)
  const [query, setQuery] = useState('')
  const [policyId, setPolicyId] = useState('')
  const policies = crm.book.policies
    .filter((policy) => policy.status === 'Active' || policy.status === 'Issued')
    .filter((policy) => matches(query, [policy.number, who.customer(policy.customerId), policy.line, policy.cover]))

  return (
    <div className="split">
      <section className="panel">
        <header className="panel-head">
          <h2>Find the policy</h2>
        </header>
        <div className="pad">
          <input
            className="field"
            value={query}
            placeholder="Policy number, customer, or line"
            aria-label="Find a policy"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <ul className="plain">
          {policies.map((policy) => (
            <li key={policy.id}>
              <button type="button" className="link-row" onClick={() => setPolicyId(policy.id)}>
                <span>
                  <strong>{policy.number}</strong>
                  <small>
                    {who.customer(policy.customerId)} · {policy.cover}
                  </small>
                </span>
                <LinePill line={policy.line} />
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="panel pad">
        <h2>Incident</h2>
        {policyId ? <ClaimForm policyId={policyId} /> : <p className="quiet">Choose a policy first.</p>}
      </section>
    </div>
  )
}

export function ClaimDetail() {
  const crm = useCrm()
  const who = names(crm.data)
  const claims = [...crm.book.claims].sort((a, b) => a.filed.localeCompare(b.filed))
  const focused = crm.focus?.type === 'claim' ? crm.focus.id : ''
  const [picked, setPicked] = useState(focused || claims[0]?.id || '')
  const claim = claims.find((item) => item.id === (focused || picked)) ?? claims[0]
  const [note, setNote] = useState('')
  const [settlement, setSettlement] = useState('')
  const [kind, setKind] = useState<ActivityKind>('Note')
  const [body, setBody] = useState('')
  if (!claim) return <p className="quiet">No claims on this book.</p>
  const policy = who.policy(claim.policyId)
  const next = nextClaimStatuses(claim.status)
  const canDecide = allows(crm.user, 'claims.review')
  const timeline = crm.book.activities.filter((item) => item.entity === 'claim' && item.entityId === claim.id)

  return (
    <div className="stack">
      <select
        className="field"
        aria-label="Claim"
        value={claim.id}
        onChange={(event) => {
          setPicked(event.target.value)
          setNote('')
          crm.openFocus({ type: 'claim', id: event.target.value })
        }}
      >
        {claims.map((item) => (
          <option key={item.id} value={item.id}>
            {item.number} · {who.customer(item.customerId)}
          </option>
        ))}
      </select>
      <section className="panel pad">
        <div className="policy-pills">
          <Badge value={claim.status} />
          {policy ? <LinePill line={policy.line} /> : null}
        </div>
        <h2>{claim.number}</h2>
        <p>
          {who.customer(claim.customerId)} · {claim.peril} · filed {formatDate(claim.filed)} · estimate {inr(claim.amount)}
        </p>
        {policy ? (
          <p className="quiet">
            {policy.status} · {policy.cover}. Sum insured {inr(policy.sumInsured)}. In force {formatDate(policy.start)} to {formatDate(policy.end)}.
            {claim.incident ? ` Incident ${formatDate(claim.incident)}.` : ''}
          </p>
        ) : null}
        {claim.settlement ? <p>Settlement {inr(claim.settlement)}</p> : null}
      </section>
      <section className="panel pad">
        <h2>Documents</h2>
        {claim.docs.map((doc) => (
          <label className="check" key={doc.label}>
            <input
              type="checkbox"
              checked={doc.received}
              onChange={(event) =>
                crm.setClaimDocs(
                  claim.id,
                  claim.docs.map((item) => (item.label === doc.label ? { ...item, received: event.target.checked } : item)),
                )
              }
            />
            {doc.label}
          </label>
        ))}
        {claim.docs.some((doc) => !doc.received) ? (
          <button
            type="button"
            className="btn tiny"
            onClick={() => {
              const customer = crm.data.customers.find((item) => item.id === claim.customerId)
              const missing = claim.docs.filter((doc) => !doc.received).map((doc) => doc.label)
              const url = customer ? whatsappClaimDocs(customer.phone, customer.name, claim.number, missing) : ''
              if (url) openWhatsApp(url)
            }}
          >
            Remind for missing documents
          </button>
        ) : null}
      </section>
      <section className="panel pad">
        <h2>Notes and decision</h2>
        {claim.insurerNote ? <p>{claim.insurerNote}</p> : <p className="quiet">No insurer note yet.</p>}
        {canDecide && next.length > 0 ? (
          <form
            className="stack"
            onSubmit={(event: FormEvent) => {
              event.preventDefault()
            }}
          >
            <Field label={next.includes('Approved') || next.includes('Rejected') ? 'Reason' : 'Note'}>
              <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} />
            </Field>
            {next.includes('Approved') || next.includes('Settled') ? (
              <Field label={next.includes('Settled') ? 'Amount paid (₹)' : 'Approved amount (₹)'}>
                <input type="number" min={1} value={settlement || String(claim.settlement ?? claim.amount)} onChange={(event) => setSettlement(event.target.value)} />
              </Field>
            ) : null}
            <div className="actions-cell">
              {next.map((status) => (
                <button
                  key={status}
                  type="button"
                  className={status === 'Rejected' ? 'btn danger tiny' : 'btn tiny'}
                  onClick={() =>
                    crm.setClaimStatus(
                      claim.id,
                      status as ClaimStatus,
                      note,
                      status === 'Approved' || status === 'Settled' ? Number(settlement || claim.settlement || claim.amount) : undefined,
                    )
                  }
                >
                  {claimStepLabel(status)}
                </button>
              ))}
            </div>
          </form>
        ) : null}
      </section>
      <section className="panel pad">
        <h2>Timeline</h2>
        {timeline.length === 0 ? <p className="quiet">No notes on this file yet.</p> : null}
        <ul className="plain">
          {timeline.map((item) => (
            <li key={item.id}>
              <span>
                <strong>
                  {item.kind} · {formatWhen(item.at)}
                </strong>
                <small>{item.body}</small>
              </span>
            </li>
          ))}
        </ul>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault()
            crm.addActivity({ entity: 'claim', entityId: claim.id, kind, body })
            setBody('')
          }}
        >
          <div className="grid-2">
            <Field label="Kind">
              <select value={kind} onChange={(event) => setKind(event.target.value as ActivityKind)}>
                {ACTIVITY_KINDS.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </Field>
            <Field label="Note">
              <input value={body} onChange={(event) => setBody(event.target.value)} required />
            </Field>
          </div>
          <button type="submit" className="btn tiny">
            Add note
          </button>
        </form>
      </section>
    </div>
  )
}

export function PendingDocs() {
  const crm = useCrm()
  const who = names(crm.data)
  const [wait, setWait] = useState('All')
  const [docType, setDocType] = useState('All')
  const [scope, setScope] = useState(crm.preset === 'claims:docs' ? 'pending' : 'All')
  const missingLabels = [
    ...new Set(crm.book.claims.flatMap((claim) => claim.docs.filter((doc) => !doc.received).map((doc) => doc.label))),
  ].sort()
  const rows = crm.book.claims
    .filter((claim) => claimOpen(claim.status) && claim.docs.some((doc) => !doc.received))
    .filter((claim) => scope === 'All' || claim.status === 'Documents pending')
    .map((claim) => ({ claim, waiting: claimAge(claim.filed), missing: claim.docs.filter((doc) => !doc.received).map((doc) => doc.label) }))
    .filter((row) => (wait === '7' ? row.waiting > 7 : wait === '14' ? row.waiting > 14 : wait === '30' ? row.waiting > 30 : true))
    .filter((row) => docType === 'All' || row.missing.includes(docType))
    .filter((row) => matches(crm.query, [row.claim.number, row.claim.peril, who.customer(row.claim.customerId), ...row.missing]))
    .sort((a, b) => b.waiting - a.waiting)

  return (
    <div className="stack">
      <div className="filters">
        <label className="filter-line">
          <span>Showing</span>
          <select className="filter-select" value={scope} onChange={(event) => setScope(event.target.value)}>
            <option value="All">Any missing paper</option>
            <option value="pending">Status is Documents pending</option>
          </select>
        </label>
        <label className="filter-line">
          <span>Days waiting</span>
          <select className="filter-select" value={wait} onChange={(event) => setWait(event.target.value)}>
            <option value="All">Any</option>
            <option value="7">Over 7 days</option>
            <option value="14">Over 14 days</option>
            <option value="30">Over 30 days</option>
          </select>
        </label>
        <label className="filter-line">
          <span>Document type</span>
          <select className="filter-select" value={docType} onChange={(event) => setDocType(event.target.value)}>
            <option>All</option>
            {missingLabels.map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        </label>
      </div>
      {rows.length === 0 ? (
        <p className="quiet panel pad">No claims are waiting on documents.</p>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Claim no.</th>
                <th>Customer</th>
                <th>Missing documents</th>
                <th>Days waiting</th>
                <th>Last reminder</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const customer = crm.data.customers.find((item) => item.id === row.claim.customerId)
                const reminder = crm.book.activities
                  .filter((item) => item.entity === 'claim' && item.entityId === row.claim.id && item.body.startsWith('Reminder sent'))
                  .sort((a, b) => b.at.localeCompare(a.at))[0]
                return (
                  <tr key={row.claim.id}>
                    <td>
                      <button
                        type="button"
                        className="text-btn"
                        onClick={() => {
                          crm.openFocus({ type: 'claim', id: row.claim.id })
                          crm.setView('claims')
                        }}
                      >
                        {row.claim.number}
                      </button>
                    </td>
                    <td>{who.customer(row.claim.customerId)}</td>
                    <td>{row.missing.join(', ')}</td>
                    <td>{row.waiting}</td>
                    <td>{reminder ? formatWhen(reminder.at) : 'Not sent'}</td>
                    <td>
                      <button
                        type="button"
                        className="btn tiny"
                        onClick={() => {
                          const url = customer ? whatsappClaimDocs(customer.phone, customer.name, row.claim.number, row.missing) : ''
                          if (url) openWhatsApp(url)
                          crm.addActivity({
                            entity: 'claim',
                            entityId: row.claim.id,
                            kind: 'Note',
                            body: `Reminder sent for ${row.missing.join(', ')}`,
                          })
                        }}
                      >
                        Remind
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

type ReportPeriod = 'Month' | 'Quarter' | 'All'

function inReportPeriod(iso: string, period: ReportPeriod) {
  if (period === 'All') return true
  if (period === 'Month') return iso.startsWith(TODAY.slice(0, 7))
  const month = Number(TODAY.slice(5, 7))
  const start = month <= 3 ? '01' : month <= 6 ? '04' : month <= 9 ? '07' : '10'
  return iso.slice(0, 7) >= `${TODAY.slice(0, 4)}-${start}` && iso.startsWith(TODAY.slice(0, 4))
}

export function ClaimsReport() {
  const crm = useCrm()
  const who = names(crm.data)
  const [period, setPeriod] = useState<ReportPeriod>('All')
  const [insurer, setInsurer] = useState('All')
  const [product, setProduct] = useState<'All' | Line>('All')
  const claims = crm.book.claims.filter((claim) => {
    const policy = crm.data.policies.find((item) => item.id === claim.policyId)
    if (!inReportPeriod(claim.filed, period)) return false
    if (insurer !== 'All' && policy?.insurerId !== insurer) return false
    if (product !== 'All' && policy?.line !== product) return false
    return true
  })
  const groups = crm.data.insurers
    .map((company) => {
      const rows = claims.filter((claim) => crm.data.policies.find((item) => item.id === claim.policyId)?.insurerId === company.id)
      const settled = rows.filter((claim) => claim.status === 'Settled' || claim.status === 'Closed')
      const ages = rows.map((claim) => claimAge(claim.filed))
      return {
        company,
        claims: rows.length,
        approved: rows.filter((claim) => claim.status === 'Approved' || claim.status === 'Settled' || claim.status === 'Closed').length,
        rejected: rows.filter((claim) => claim.status === 'Rejected').length,
        amount: settled.reduce((sum, claim) => sum + (claim.settlement ?? 0), 0),
        average: ages.length ? Math.round(ages.reduce((sum, age) => sum + age, 0) / ages.length) : 0,
      }
    })
    .filter((row) => row.claims > 0)

  return (
    <div className="stack">
      <div className="filters">
        <label className="filter-line">
          <span>Period</span>
          <select className="filter-select" value={period} onChange={(event) => setPeriod(event.target.value as ReportPeriod)}>
            <option value="Month">This month</option>
            <option value="Quarter">This quarter</option>
            <option value="All">All</option>
          </select>
        </label>
        <label className="filter-line">
          <span>Insurer</span>
          <select className="filter-select" value={insurer} onChange={(event) => setInsurer(event.target.value)}>
            <option value="All">All insurers</option>
            {crm.data.insurers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Product</span>
          <select className="filter-select" value={product} onChange={(event) => setProduct(event.target.value as 'All' | Line)}>
            <option value="All">All products</option>
            {LINES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
      </div>
      {groups.length === 0 ? (
        <p className="quiet panel pad">No claims in this period.</p>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Insurer</th>
                <th>Claims</th>
                <th>Approved</th>
                <th>Rejected</th>
                <th className="money">Amount settled</th>
                <th>Average days</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((row) => (
                <tr key={row.company.id}>
                  <td>{who.insurer(row.company.id)}</td>
                  <td>{row.claims}</td>
                  <td>{row.approved}</td>
                  <td>{row.rejected}</td>
                  <td className="money">{inr(row.amount)}</td>
                  <td>{row.average}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="quiet">Average days run from the filing date to today. A separate settlement date is not stored.</p>
    </div>
  )
}
