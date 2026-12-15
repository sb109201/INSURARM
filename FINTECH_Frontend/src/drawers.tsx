import { useState } from 'react'
import type { FormEvent } from 'react'
import { formatDate, formatWhen, inr } from './format.ts'
import { names } from './names.ts'
import { allows, deskKind } from './access.ts'
import { leadScore, nextClaimStatuses, scoreReasons } from './rules.ts'
import { useCrm } from './store.tsx'
import { ACTIVITY_KINDS } from './types.ts'
import type { ActivityKind, ClaimStatus, Customer } from './types.ts'
import { Badge, Field, LEAD_PROGRESS, LinePill, Overlay, TaskProgress, WhatsApp } from './ui.tsx'
import { kycLink, openWhatsApp, whatsappKyc, whatsappKycDecision } from './whatsapp.ts'

export function Drawers() {
  const crm = useCrm()
  if (!crm.focus) return null
  if (crm.focus.type === 'lead') return <LeadDrawer id={crm.focus.id} />
  if (crm.focus.type === 'customer') return <CustomerDrawer id={crm.focus.id} />
  if (crm.focus.type === 'policy') return <PolicyDrawer id={crm.focus.id} />
  if (deskKind(crm.user) === 'claims' && crm.view === 'claims') return null
  return <ClaimDrawer id={crm.focus.id} />
}

function LeadDrawer({ id }: { id: string }) {
  const crm = useCrm()
  const lead = crm.book.leads.find((item) => item.id === id) ?? crm.data.leads.find((item) => item.id === id)
  const who = names(crm.data)
  const [followUp, setFollowUp] = useState(lead?.followUp ?? '')
  const [reason, setReason] = useState('')
  const [agentId, setAgentId] = useState(lead?.agentId ?? '')
  if (!lead) return null
  const quotes = crm.book.quotations.filter((quote) => quote.leadId === lead.id)
  const sales = allows(crm.user, 'leads.create') || allows(crm.user, 'quotes.manage')
  const closed = lead.status === 'Converted' || lead.status === 'Lost'

  return (
    <Overlay title={lead.name} onClose={crm.closeFocus} variant="drawer">
      <div className="stack">
        <TaskProgress steps={LEAD_PROGRESS} current={lead.status} />
        <div className="policy-pills">
          <LinePill line={lead.line} />
          <span className="quiet">Priority {leadScore(lead)}</span>
        </div>
        <p className="quiet">{scoreReasons(lead).join(' · ')}</p>
        <dl className="facts">
          <div>
            <dt>Phone</dt>
            <dd className="with-wa">
              {lead.phone}
              <WhatsApp phone={lead.phone} name={lead.name} />
            </dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{lead.email}</dd>
          </div>
          <div>
            <dt>City</dt>
            <dd>{lead.city}</dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>{lead.source}</dd>
          </div>
          <div>
            <dt>Advisor</dt>
            <dd>{who.agent(lead.agentId)}</dd>
          </div>
          <div>
            <dt>Opened</dt>
            <dd>{formatDate(lead.created)}</dd>
          </div>
        </dl>
        <p>{lead.requirement}</p>
        <div className="actions-cell">
          <button
            type="button"
            className="btn tiny"
            onClick={() => {
              const url = whatsappKyc(lead.phone, lead.name, kycLink('lead', lead.id))
              if (url) openWhatsApp(url)
            }}
          >
            Send KYC on WhatsApp
          </button>
        </div>
        <p className="quiet">
          {lead.govId
            ? `Government ID received: ${lead.govId.kind} · ${lead.govId.fileName}`
            : 'No government ID uploaded yet. The WhatsApp message includes the KYC form.'}
        </p>
        {lead.lostReason ? <p className="quiet">Lost: {lead.lostReason}</p> : null}
        {lead.customerId ? (
          <button type="button" className="btn ghost" onClick={() => crm.openFocus({ type: 'customer', id: lead.customerId! })}>
            Open customer
          </button>
        ) : null}
        {sales && !closed ? (
          <>
            <form
              className="inline-form"
              onSubmit={(event) => {
                event.preventDefault()
                crm.setFollowUp(lead.id, followUp)
              }}
            >
              <Field label="Follow-up">
                <input type="date" value={followUp} onChange={(event) => setFollowUp(event.target.value)} required />
              </Field>
              <button type="submit" className="btn tiny">
                Save date
              </button>
            </form>
            <div className="actions-cell">
              {lead.status === 'New' ? (
                <button type="button" className="btn tiny" onClick={() => crm.markContacted(lead.id)}>
                  Mark contacted
                </button>
              ) : null}
              <button type="button" className="btn tiny" onClick={() => crm.openModal({ type: 'quote', leadId: lead.id })}>
                New quotation
              </button>
              <button type="button" className="btn primary tiny" onClick={() => crm.openModal({ type: 'convert', leadId: lead.id })}>
                Convert
              </button>
            </div>
            {allows(crm.user, 'leads.assign') ? (
              <form
                className="inline-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  crm.assignLead(lead.id, agentId)
                }}
              >
                <Field label="Reassign">
                  <select value={agentId} onChange={(event) => setAgentId(event.target.value)}>
                    {crm.data.agents.filter((agent) => agent.active).map((agent) => (
                      <option key={agent.id} value={agent.id}>
                        {agent.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <button type="submit" className="btn ghost tiny">
                  Assign
                </button>
              </form>
            ) : null}
            <form
              className="inline-form"
              onSubmit={(event) => {
                event.preventDefault()
                crm.markLost(lead.id, reason)
              }}
            >
              <Field label="Mark lost">
                <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason" />
              </Field>
              <button type="submit" className="btn danger tiny">
                Lost
              </button>
            </form>
          </>
        ) : null}
        {quotes.length > 0 ? (
          <section>
            <h3>Quotations</h3>
            <ul className="plain">
              {quotes.map((quote) => (
                <li key={quote.id}>
                  <span>
                    <strong>{who.product(quote.productId)}</strong>
                    <small>
                      {inr(quote.premium)} · {quote.status}
                    </small>
                  </span>
                  <Badge value={quote.status} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <ActivityList entity="lead" entityId={lead.id} />
      </div>
    </Overlay>
  )
}

function CustomerDrawer({ id }: { id: string }) {
  const crm = useCrm()
  const customer = crm.book.customers.find((item) => item.id === id)
  const who = names(crm.data)
  const [pan, setPan] = useState('')
  const [kycReason, setKycReason] = useState('')
  const [depName, setDepName] = useState('')
  const [depRelation, setDepRelation] = useState('')
  if (!customer) return null
  const canEdit = allows(crm.user, 'customers.edit')
  const canVerify = allows(crm.user, 'kyc.verify') || allows(crm.user, 'claims.review')
  const canQuote = allows(crm.user, 'quotes.manage')
  const policies = crm.book.policies.filter((policy) => policy.customerId === customer.id)
  const payments = crm.book.payments.filter((payment) => payment.customerId === customer.id)
  const claims = crm.book.claims.filter((claim) => claim.customerId === customer.id)

  function saveDocs(next: Customer['kycDocs'], panValue = '') {
    crm.setKycDocs(customer!.id, next, panValue)
  }

  return (
    <Overlay title={customer.name} onClose={crm.closeFocus} variant="drawer">
      <div className="stack">
        <div className="policy-pills">
          <Badge value={customer.segment} />
          <Badge value={customer.kyc} />
        </div>
        <dl className="facts">
          <div>
            <dt>Phone</dt>
            <dd className="with-wa">
              {customer.phone}
              <WhatsApp phone={customer.phone} name={customer.name} />
            </dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{customer.email}</dd>
          </div>
          <div>
            <dt>City</dt>
            <dd>{customer.city}</dd>
          </div>
          <div>
            <dt>Advisor</dt>
            <dd>{who.agent(customer.agentId)}</dd>
          </div>
          <div>
            <dt>Customer since</dt>
            <dd>{formatDate(customer.since)}</dd>
          </div>
          <div>
            <dt>PAN</dt>
            <dd>{canEdit ? (customer.maskedPan ?? 'Not on file') : customer.maskedPan ? 'On file' : 'Not on file'}</dd>
          </div>
        </dl>
        <p className="quiet">
          {customer.consent.accepted
            ? `Consent recorded ${customer.consent.at ? formatWhen(customer.consent.at) : ''}. ${customer.consent.purpose}`
            : 'Consent is not on file.'}
        </p>
        <section>
          <h3>KYC checklist</h3>
          <p className="quiet">Tick what is in the physical packet. Aadhaar numbers are not collected here.</p>
          <div className="actions-cell">
            <button
              type="button"
              className="btn tiny"
              onClick={() => {
                const url = whatsappKyc(customer.phone, customer.name, kycLink('customer', customer.id))
                if (url) openWhatsApp(url)
              }}
            >
              Send KYC on WhatsApp
            </button>
          </div>
          <p className="quiet">
            {customer.govId
              ? `Government ID received: ${customer.govId.kind} · ${customer.govId.fileName}`
              : 'The customer uploads PAN, passport, voter ID, or a driving licence on the form.'}
          </p>
          <label className="check">
            <input
              type="checkbox"
              checked={customer.kycDocs.pan}
              disabled={!canEdit || !customer.maskedPan}
              onChange={(event) => saveDocs({ ...customer.kycDocs, pan: event.target.checked })}
            />
            PAN on file {canEdit && customer.maskedPan ? `(${customer.maskedPan})` : ''}
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={customer.kycDocs.address}
              disabled={!canEdit}
              onChange={(event) => saveDocs({ ...customer.kycDocs, address: event.target.checked })}
            />
            Address proof on file
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={customer.kycDocs.photo}
              disabled={!canEdit}
              onChange={(event) => saveDocs({ ...customer.kycDocs, photo: event.target.checked })}
            />
            Photograph on file
          </label>
          {canEdit ? (
            <form
              className="inline-form"
              onSubmit={(event) => {
                event.preventDefault()
                saveDocs({ ...customer.kycDocs, pan: true }, pan)
                setPan('')
              }}
            >
              <Field label="Record PAN">
                <input value={pan} onChange={(event) => setPan(event.target.value.toUpperCase())} placeholder="ABCDE1234F" />
              </Field>
              <button type="submit" className="btn tiny">
                Mask and save
              </button>
            </form>
          ) : null}
          {customer.kycReason && customer.kyc !== 'Verified' ? <p>{customer.kycReason}</p> : null}
          {canVerify || canQuote ? (
            <div className="stack">
              {canVerify ? (
                <Field label="Reason if not approved">
                  <input value={kycReason} onChange={(event) => setKycReason(event.target.value)} />
                </Field>
              ) : null}
              <div className="actions-cell">
                {canVerify ? (
                  <button type="button" className="btn primary tiny" onClick={() => crm.decideKyc({ type: 'customer', id: customer.id }, 'Verified', '')}>
                    Approve
                  </button>
                ) : null}
                {canVerify ? (
                  <button
                    type="button"
                    className="btn danger tiny"
                    onClick={() => {
                      const reason = kycReason.trim()
                      if (reason.length < 3) return
                      crm.decideKyc({ type: 'customer', id: customer.id }, 'Rejected', reason)
                      const url = whatsappKycDecision(customer.phone, customer.name, kycLink('customer', customer.id), 'Rejected', reason)
                      if (url) openWhatsApp(url)
                    }}
                  >
                    Reject
                  </button>
                ) : null}
                {canVerify ? (
                  <button
                    type="button"
                    className="btn tiny"
                    onClick={() => {
                      const reason = kycReason.trim()
                      if (reason.length < 3) return
                      crm.decideKyc({ type: 'customer', id: customer.id }, 'On hold', reason)
                      const url = whatsappKycDecision(customer.phone, customer.name, kycLink('customer', customer.id), 'On hold', reason)
                      if (url) openWhatsApp(url)
                    }}
                  >
                    Put on hold
                  </button>
                ) : null}
                {canQuote ? (
                  <button type="button" className="btn ghost tiny" onClick={() => crm.openModal({ type: 'quote', customerId: customer.id })}>
                    New quotation
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </section>
        <section>
          <h3>Family</h3>
          {customer.dependents.length === 0 ? <p className="quiet">No dependants yet.</p> : null}
          <ul className="plain">
            {customer.dependents.map((person) => (
              <li key={person.id}>
                <span>
                  <strong>{person.name}</strong>
                  <small>{person.relation}</small>
                </span>
              </li>
            ))}
          </ul>
          {canEdit ? (
            <form
              className="inline-form"
              onSubmit={(event) => {
                event.preventDefault()
                crm.addDependent(customer.id, depName, depRelation)
                setDepName('')
                setDepRelation('')
              }}
            >
              <Field label="Name">
                <input value={depName} onChange={(event) => setDepName(event.target.value)} />
              </Field>
              <Field label="Relation">
                <input value={depRelation} onChange={(event) => setDepRelation(event.target.value)} />
              </Field>
              <button type="submit" className="btn tiny">
                Add
              </button>
            </form>
          ) : null}
        </section>
        <section>
          <h3>Policies</h3>
          <ul className="plain">
            {policies.map((policy) => (
              <li key={policy.id}>
                <button type="button" className="link-row" onClick={() => crm.openFocus({ type: 'policy', id: policy.id })}>
                  <span>
                    <strong>{policy.number}</strong>
                    <small>{inr(policy.premium)}</small>
                  </span>
                  <Badge value={policy.status} />
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3>Premiums</h3>
          <ul className="plain">
            {payments.map((payment) => (
              <li key={payment.id}>
                <span>
                  <strong>{inr(payment.amount)}</strong>
                  <small>{payment.receipt ?? payment.status}</small>
                </span>
                <Badge value={payment.status} />
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3>Claims</h3>
          <ul className="plain">
            {claims.map((claim) => (
              <li key={claim.id}>
                <button type="button" className="link-row" onClick={() => crm.openFocus({ type: 'claim', id: claim.id })}>
                  <span>
                    <strong>{claim.number}</strong>
                    <small>{claim.peril}</small>
                  </span>
                  <Badge value={claim.status} />
                </button>
              </li>
            ))}
          </ul>
        </section>
        <ActivityList entity="customer" entityId={customer.id} />
      </div>
    </Overlay>
  )
}

function PolicyDrawer({ id }: { id: string }) {
  const crm = useCrm()
  const policy = crm.book.policies.find((item) => item.id === id)
  const who = names(crm.data)
  const [note, setNote] = useState('')
  const [nomineeName, setNomineeName] = useState('')
  const [nomineeRelation, setNomineeRelation] = useState('')
  const [nomineeShare, setNomineeShare] = useState('100')
  const [confirmCancel, setConfirmCancel] = useState(false)
  if (!policy) return null
  const canEndorse = allows(crm.user, 'policies.endorse')
  const canRenew = allows(crm.user, 'policies.renew')
  const canClaim = allows(crm.user, 'claims.register')
  const canCancel = allows(crm.user, 'policies.cancel')
  const renewed = crm.data.policies.some((item) => item.priorPolicyId === policy.id && item.status !== 'Cancelled')

  return (
    <Overlay title={policy.number} onClose={crm.closeFocus} variant="drawer">
      <div className="stack">
        <div className="policy-pills">
          <Badge value={policy.status} />
          <LinePill line={policy.line} />
        </div>
        <dl className="facts">
          <div>
            <dt>Customer</dt>
            <dd>
              <button type="button" className="text-btn" onClick={() => crm.openFocus({ type: 'customer', id: policy.customerId })}>
                {who.customer(policy.customerId)}
              </button>
            </dd>
          </div>
          <div>
            <dt>Insurer</dt>
            <dd>{who.insurer(policy.insurerId)}</dd>
          </div>
          <div>
            <dt>Product</dt>
            <dd>{who.product(policy.productId)}</dd>
          </div>
          <div>
            <dt>Premium</dt>
            <dd>{inr(policy.premium)}</dd>
          </div>
          <div>
            <dt>Sum insured</dt>
            <dd>{inr(policy.sumInsured)}</dd>
          </div>
          <div>
            <dt>Term</dt>
            <dd>
              {formatDate(policy.start)} – {formatDate(policy.end)}
            </dd>
          </div>
        </dl>
        <p>{policy.cover}</p>
        {policy.status === 'Issued' ? <p className="quiet">Bound, and not in force until the start date.</p> : null}
        <section>
          <h3>Nominee</h3>
          {policy.nominee ? (
            <p>
              {policy.nominee.name} · {policy.nominee.relation} · {policy.nominee.share}%
            </p>
          ) : (
            <p className="quiet">No nominee on this policy.</p>
          )}
          {canEndorse && (policy.status === 'Active' || policy.status === 'Issued') ? (
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault()
                crm.setNominee(policy.id, {
                  name: nomineeName,
                  relation: nomineeRelation,
                  share: Number(nomineeShare),
                })
              }}
            >
              <div className="grid-2">
                <Field label="Nominee name">
                  <input value={nomineeName} onChange={(event) => setNomineeName(event.target.value)} />
                </Field>
                <Field label="Relation">
                  <input value={nomineeRelation} onChange={(event) => setNomineeRelation(event.target.value)} />
                </Field>
              </div>
              <Field label="Share %">
                <input value={nomineeShare} onChange={(event) => setNomineeShare(event.target.value)} inputMode="numeric" />
              </Field>
              <button type="submit" className="btn tiny">
                Record nominee
              </button>
            </form>
          ) : null}
        </section>
        <section>
          <h3>Endorsements</h3>
          {policy.endorsements.length === 0 ? <p className="quiet">None on this term.</p> : null}
          <ul className="plain">
            {policy.endorsements.map((item) => (
              <li key={`${item.at}-${item.note}`}>
                <span>
                  <strong>{formatDate(item.at)}</strong>
                  <small>{item.note}</small>
                </span>
              </li>
            ))}
          </ul>
          {canEndorse && (policy.status === 'Active' || policy.status === 'Issued') ? (
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault()
                crm.addEndorsement(policy.id, note)
                setNote('')
              }}
            >
              <Field label="Add endorsement">
                <input value={note} onChange={(event) => setNote(event.target.value)} />
              </Field>
              <button type="submit" className="btn tiny">
                Record endorsement
              </button>
            </form>
          ) : null}
        </section>
        {canRenew && policy.status === 'Active' && !renewed ? (
          <button type="button" className="btn primary" onClick={() => crm.openModal({ type: 'renew', policyId: policy.id })}>
            Renew
          </button>
        ) : null}
        {canClaim ? (
          <button type="button" className="btn ghost" onClick={() => crm.openModal({ type: 'claim', policyId: policy.id })}>
            Register a claim
          </button>
        ) : null}
        {canCancel && policy.status !== 'Cancelled' && policy.status !== 'Expired' ? (
          confirmCancel ? (
            <button type="button" className="btn danger" onClick={() => crm.cancelPolicy(policy.id)}>
              Confirm cancellation
            </button>
          ) : (
            <button type="button" className="btn danger" onClick={() => setConfirmCancel(true)}>
              Cancel policy
            </button>
          )
        ) : null}
      </div>
    </Overlay>
  )
}

function ClaimDrawer({ id }: { id: string }) {
  const crm = useCrm()
  const claim = crm.book.claims.find((item) => item.id === id)
  const who = names(crm.data)
  const [note, setNote] = useState(claim?.insurerNote ?? '')
  const [settlement, setSettlement] = useState(claim ? String(claim.amount) : '')
  if (!claim) return null
  const next = nextClaimStatuses(claim.status)
  const canDecide = allows(crm.user, 'claims.review')

  return (
    <Overlay title={claim.number} onClose={crm.closeFocus} variant="drawer">
      <div className="stack">
        <div className="policy-pills">
          <Badge value={claim.status} />
        </div>
        <dl className="facts">
          <div>
            <dt>Customer</dt>
            <dd>
              <button type="button" className="text-btn" onClick={() => crm.openFocus({ type: 'customer', id: claim.customerId })}>
                {who.customer(claim.customerId)}
              </button>
            </dd>
          </div>
          <div>
            <dt>Policy</dt>
            <dd>
              <button type="button" className="text-btn" onClick={() => crm.openFocus({ type: 'policy', id: claim.policyId })}>
                {who.policy(claim.policyId)?.number ?? '—'}
              </button>
            </dd>
          </div>
          <div>
            <dt>Loss</dt>
            <dd>{claim.peril}</dd>
          </div>
          <div>
            <dt>Estimate</dt>
            <dd>{inr(claim.amount)}</dd>
          </div>
          <div>
            <dt>Handler</dt>
            <dd>{who.user(claim.handlerId)}</dd>
          </div>
          <div>
            <dt>Filed</dt>
            <dd>{formatDate(claim.filed)}</dd>
          </div>
        </dl>
        {claim.settlement ? <p>Settlement {inr(claim.settlement)}</p> : null}
        <section>
          <h3>Documents received</h3>
          <p className="quiet">Files stay in the claim packet. This desk only tracks the checklist.</p>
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
        </section>
        {canDecide && next.length > 0 ? (
          <form
            className="stack"
            onSubmit={(event: FormEvent) => {
              event.preventDefault()
            }}
          >
            <Field label="Insurer response">
              <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} />
            </Field>
            {next.includes('Settled') ? (
              <Field label="Settlement (₹)">
                <input type="number" min={1} value={settlement} onChange={(event) => setSettlement(event.target.value)} />
              </Field>
            ) : null}
            <div className="actions-cell">
              {next.map((status) => (
                <button
                  key={status}
                  type="button"
                  className={status === 'Rejected' ? 'btn danger tiny' : 'btn tiny'}
                  onClick={() => crm.setClaimStatus(claim.id, status as ClaimStatus, note, Number(settlement))}
                >
                  Mark {status.toLowerCase()}
                </button>
              ))}
            </div>
          </form>
        ) : (
          claim.insurerNote ? <p>{claim.insurerNote}</p> : null
        )}
        <ActivityList entity="claim" entityId={claim.id} />
      </div>
    </Overlay>
  )
}

function ActivityList({ entity, entityId }: { entity: 'lead' | 'customer' | 'claim'; entityId: string }) {
  const crm = useCrm()
  const who = names(crm.data)
  const [kind, setKind] = useState<ActivityKind>('Note')
  const [body, setBody] = useState('')
  const rows = crm.book.activities.filter((item) => item.entity === entity && item.entityId === entityId)

  return (
    <section>
      <h3>Activity</h3>
      {rows.length === 0 ? <p className="quiet">No notes yet.</p> : null}
      <ul className="plain">
        {rows.map((item) => (
          <li key={item.id}>
            <span>
              <strong>
                {item.kind} · {formatWhen(item.at)}
              </strong>
              <small>
                {item.body} · {who.agent(item.agentId)}
              </small>
            </span>
          </li>
        ))}
      </ul>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          crm.addActivity({ entity, entityId, kind, body })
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
            <input value={body} onChange={(event) => setBody(event.target.value)} />
          </Field>
        </div>
        <button type="submit" className="btn tiny">
          Add note
        </button>
      </form>
    </section>
  )
}
