import { useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { allows } from './access.ts'
import { TODAY, formatDate, inr } from './format.ts'
import { readLeadFile } from './importFile.ts'
import { names } from './names.ts'
import { defaultSegment } from './rules.ts'
import { useCrm } from './store.tsx'
import { CONSENT_PURPOSE, DEPARTMENTS, LINES, PAY_MODES, SEGMENTS, SOURCES, TICKET_KINDS } from './types.ts'
import type { Department, Line, PayMode, Segment, Source, TicketKind } from './types.ts'
import { Field, Overlay } from './ui.tsx'

export function Forms() {
  const crm = useCrm()
  if (!crm.modal) return null
  const close = crm.closeModal
  switch (crm.modal.type) {
    case 'lead':
      return (
        <Overlay title="New lead" onClose={close} variant="modal">
          <LeadForm />
        </Overlay>
      )
    case 'import':
      return (
        <Overlay title="Import leads" onClose={close} variant="modal">
          <ImportForm />
        </Overlay>
      )
    case 'quote':
      return (
        <Overlay title="New quotation" onClose={close} variant="modal">
          <QuoteForm leadId={crm.modal.leadId} customerId={crm.modal.customerId} />
        </Overlay>
      )
    case 'convert':
      return (
        <Overlay title="Convert to customer" onClose={close} variant="modal">
          <ConvertForm leadId={crm.modal.leadId} />
        </Overlay>
      )
    case 'payment':
      return (
        <Overlay title="Record premium" onClose={close} variant="modal">
          <PaymentForm quotationId={crm.modal.quotationId} />
        </Overlay>
      )
    case 'claim':
      return (
        <Overlay title="Register claim" onClose={close} variant="modal">
          <ClaimForm policyId={crm.modal.policyId} />
        </Overlay>
      )
    case 'renew':
      return (
        <Overlay title="Renew policy" onClose={close} variant="modal">
          <RenewForm policyId={crm.modal.policyId} />
        </Overlay>
      )
    case 'agent':
      return (
        <Overlay title="Add agent" onClose={close} variant="modal">
          <AgentForm />
        </Overlay>
      )
    case 'ticket':
      return (
        <Overlay title="New ticket" onClose={close} variant="modal">
          <TicketForm />
        </Overlay>
      )
  }
}

function LeadForm() {
  const crm = useCrm()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [city, setCity] = useState('')
  const [line, setLine] = useState<Line>('Motor')
  const [source, setSource] = useState<Source>('Referral')
  const [requirement, setRequirement] = useState('')
  const [followUp, setFollowUp] = useState('')
  const [agentId, setAgentId] = useState(crm.user.agentId ?? crm.data.agents[0]?.id ?? '')

  function submit(event: FormEvent) {
    event.preventDefault()
    crm.createLead({
      name,
      phone,
      email,
      city,
      line,
      source,
      requirement,
      agentId,
      followUp: followUp || null,
    })
  }

  return (
    <form className="stack" onSubmit={submit}>
      <Field label="Name">
        <input value={name} onChange={(event) => setName(event.target.value)} required />
      </Field>
      <div className="grid-2">
        <Field label="Mobile">
          <input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="98XXXXXXXX" required />
        </Field>
        <Field label="Email">
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </Field>
      </div>
      <div className="grid-2">
        <Field label="City">
          <input value={city} onChange={(event) => setCity(event.target.value)} required />
        </Field>
        <Field label="Line">
          <select value={line} onChange={(event) => setLine(event.target.value as Line)}>
            {LINES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid-2">
        <Field label="Source">
          <select value={source} onChange={(event) => setSource(event.target.value as Source)}>
            {SOURCES.filter((item) => item !== 'Import').map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
        <Field label="Follow-up">
          <input type="date" value={followUp} onChange={(event) => setFollowUp(event.target.value)} />
        </Field>
      </div>
      {allows(crm.user, 'leads.assign') ? (
        <Field label="Assign to">
          <select value={agentId} onChange={(event) => setAgentId(event.target.value)}>
            {crm.data.agents.filter((agent) => agent.active).map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name} · {agent.region}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field label="Requirement">
        <textarea value={requirement} onChange={(event) => setRequirement(event.target.value)} rows={3} />
      </Field>
      <button type="submit" className="btn primary">
        Save lead
      </button>
    </form>
  )
}

function ImportForm() {
  const crm = useCrm()
  const [text, setText] = useState('')
  const [agentId, setAgentId] = useState(crm.user.agentId ?? crm.data.agents[0]?.id ?? '')
  const [fileLabel, setFileLabel] = useState('')
  const [note, setNote] = useState('')
  const [reading, setReading] = useState(false)

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || reading) return
    setReading(true)
    setNote('')
    try {
      setText(await readLeadFile(file))
      setFileLabel(file.name)
    } catch (error) {
      setFileLabel('')
      setNote(error instanceof Error ? error.message : 'Could not read that file')
    } finally {
      setReading(false)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    crm.importLeads(text, agentId)
  }

  return (
    <form className="stack" onSubmit={submit}>
      <p className="quiet">
        Upload Excel, CSV, or PDF, or paste one prospect per line: name, mobile, email, city, line. Lines are Motor, Health, Life, Home, or Commercial.
      </p>
      <div className="import-files">
        <FilePick label="Excel" accept=".xlsx,.xls,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onPick={pick} />
        <FilePick label="CSV" accept=".csv,text/csv" onPick={pick} />
        <FilePick label="PDF" accept=".pdf,application/pdf" onPick={pick} />
      </div>
      {reading ? <p className="quiet">Reading the file…</p> : null}
      {fileLabel ? <p className="quiet">{fileLabel}</p> : null}
      {note ? <p className="file-note">{note}</p> : null}
      {allows(crm.user, 'leads.assign') ? (
        <Field label="Assign to">
          <select value={agentId} onChange={(event) => setAgentId(event.target.value)}>
            {crm.data.agents.filter((agent) => agent.active).map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field label="Rows">
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={6}
          placeholder={'Mehul Shah, 9845012345, mehul@example.com, Surat, Motor'}
          required
        />
      </Field>
      <button type="submit" className="btn primary" disabled={reading}>
        Import
      </button>
    </form>
  )
}

function FilePick({ label, accept, onPick }: { label: string; accept: string; onPick: (event: ChangeEvent<HTMLInputElement>) => void }) {
  return (
    <label className="btn ghost file-pick">
      {label}
      <input type="file" accept={accept} aria-label={`${label} file`} onChange={onPick} />
    </label>
  )
}

function QuoteForm({ leadId, customerId }: { leadId?: string; customerId?: string }) {
  const crm = useCrm()
  const who = names(crm.data)
  const [target, setTarget] = useState(leadId ? `lead:${leadId}` : customerId ? `customer:${customerId}` : '')
  const [productId, setProductId] = useState(crm.data.products[0]?.id ?? '')
  const [premium, setPremium] = useState('')
  const [sumInsured, setSumInsured] = useState('')
  const locked = Boolean(leadId || customerId)

  function submit(event: FormEvent) {
    event.preventDefault()
    const [kind, id] = target.split(':')
    crm.createQuote({
      leadId: kind === 'lead' ? id : undefined,
      customerId: kind === 'customer' ? id : undefined,
      productId,
      premium: Number(premium),
      sumInsured: Number(sumInsured),
    })
  }

  return (
    <form className="stack" onSubmit={submit}>
      <Field label="For">
        <select value={target} onChange={(event) => setTarget(event.target.value)} disabled={locked} required>
          <option value="">Choose</option>
          {crm.book.leads
            .filter((lead) => lead.status !== 'Lost' && lead.status !== 'Converted')
            .map((lead) => (
              <option key={lead.id} value={`lead:${lead.id}`}>
                Lead · {lead.name}
              </option>
            ))}
          {crm.book.customers.map((customer) => (
            <option key={customer.id} value={`customer:${customer.id}`}>
              Customer · {customer.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Product">
        <select value={productId} onChange={(event) => setProductId(event.target.value)}>
          {crm.data.products.map((product) => (
            <option key={product.id} value={product.id}>
              {who.insurer(product.insurerId)} · {product.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid-2">
        <Field label="Annual premium (₹)">
          <input type="number" min={1} value={premium} onChange={(event) => setPremium(event.target.value)} required />
        </Field>
        <Field label="Sum insured (₹)">
          <input type="number" min={1} value={sumInsured} onChange={(event) => setSumInsured(event.target.value)} required />
        </Field>
      </div>
      <p className="quiet">This saves a draft. Send it, then accept it. Acceptance still does not issue the policy.</p>
      <button type="submit" className="btn primary">
        Save draft
      </button>
    </form>
  )
}

function ConvertForm({ leadId }: { leadId: string }) {
  const crm = useCrm()
  const lead = crm.data.leads.find((item) => item.id === leadId)
  const [pan, setPan] = useState('')
  const [address, setAddress] = useState(false)
  const [photo, setPhoto] = useState(false)
  const [consent, setConsent] = useState(false)
  const [segment, setSegment] = useState<Segment>(lead ? defaultSegment(lead.line) : 'Retail')
  const [dob, setDob] = useState('')
  const [dependentName, setDependentName] = useState('')
  const [dependentRelation, setDependentRelation] = useState('')
  if (!lead) return <p>Lead not found.</p>

  function submit(event: FormEvent) {
    event.preventDefault()
    crm.convertLead(leadId, { pan, address, photo, consent, segment, dob, dependentName, dependentRelation })
  }

  return (
    <form className="stack" onSubmit={submit}>
      <p>
        <strong>{lead.name}</strong> becomes a customer. KYC stays pending until you verify it.
      </p>
      <div className="grid-2">
        <Field label="Segment">
          <select value={segment} onChange={(event) => setSegment(event.target.value as Segment)}>
            {SEGMENTS.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
        <Field label="Date of birth">
          <input type="date" value={dob} onChange={(event) => setDob(event.target.value)} />
        </Field>
      </div>
      <Field label="PAN">
        <input value={pan} onChange={(event) => setPan(event.target.value.toUpperCase())} placeholder="ABCDE1234F" />
      </Field>
      <p className="quiet">The full PAN is masked before it is stored. Aadhaar numbers are not collected.</p>
      <label className="check">
        <input type="checkbox" checked={address} onChange={(event) => setAddress(event.target.checked)} />
        Address proof is in the packet
      </label>
      <label className="check">
        <input type="checkbox" checked={photo} onChange={(event) => setPhoto(event.target.checked)} />
        Photograph is in the packet
      </label>
      <label className="check">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
        {CONSENT_PURPOSE}
      </label>
      <div className="grid-2">
        <Field label="Dependant name">
          <input value={dependentName} onChange={(event) => setDependentName(event.target.value)} />
        </Field>
        <Field label="Relation">
          <input value={dependentRelation} onChange={(event) => setDependentRelation(event.target.value)} />
        </Field>
      </div>
      <button type="submit" className="btn primary">
        Create customer
      </button>
    </form>
  )
}

function PaymentForm({ quotationId }: { quotationId?: string }) {
  const crm = useCrm()
  const who = names(crm.data)
  const options = crm.book.quotations.filter((quote) => quote.customerId && quote.status === 'Accepted')
  const [quoteId, setQuoteId] = useState(quotationId ?? options[0]?.id ?? '')
  const quote = crm.book.quotations.find((item) => item.id === quoteId)
  const already = crm.book.payments
    .filter((payment) => payment.quotationId === quoteId && payment.status === 'Paid')
    .reduce((sum, payment) => sum + payment.amount, 0)
  const remaining = quote ? Math.max(quote.premium - already, 0) : 0
  const [amount, setAmount] = useState(remaining ? String(remaining) : '')
  const [mode, setMode] = useState<PayMode>('UPI')
  const [receipt, setReceipt] = useState('')
  const [asDue, setAsDue] = useState(false)

  function choose(id: string) {
    setQuoteId(id)
    const next = crm.book.quotations.find((item) => item.id === id)
    const paid = crm.book.payments
      .filter((payment) => payment.quotationId === id && payment.status === 'Paid')
      .reduce((sum, payment) => sum + payment.amount, 0)
    setAmount(next ? String(Math.max(next.premium - paid, 0)) : '')
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    crm.recordPayment({
      quotationId: quoteId,
      amount: Number(amount),
      mode,
      receipt,
      asDue,
    })
  }

  return (
    <form className="stack" onSubmit={submit}>
      <Field label="Accepted quotation">
        <select value={quoteId} onChange={(event) => choose(event.target.value)} disabled={Boolean(quotationId)}>
          {options.map((item) => (
            <option key={item.id} value={item.id}>
              {who.customer(item.customerId)} · {item.line} · ₹{item.premium}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Amount (₹)">
        <input type="number" min={1} value={amount} onChange={(event) => setAmount(event.target.value)} required />
      </Field>
      <label className="check">
        <input type="checkbox" checked={asDue} onChange={(event) => setAsDue(event.target.checked)} />
        Raise a due instead of a receipt
      </label>
      {asDue ? null : (
        <div className="grid-2">
          <Field label="Mode">
            <select value={mode} onChange={(event) => setMode(event.target.value as PayMode)}>
              {PAY_MODES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </Field>
          <Field label="Receipt">
            <input value={receipt} onChange={(event) => setReceipt(event.target.value)} required />
          </Field>
        </div>
      )}
      <p className="quiet">A receipt does not issue the policy. Issuance stays on the policy queue.</p>
      <button type="submit" className="btn primary">
        {asDue ? 'Raise due' : 'Record receipt'}
      </button>
    </form>
  )
}

export function ClaimForm({ policyId }: { policyId?: string }) {
  const crm = useCrm()
  const who = names(crm.data)
  const policies = crm.book.policies.filter((policy) => policy.status === 'Active' || policy.status === 'Issued')
  const [chosen, setChosen] = useState(policyId ?? policies[0]?.id ?? '')
  const [peril, setPeril] = useState('')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [incident, setIncident] = useState(TODAY)
  const [covered, setCovered] = useState(false)
  const policy = crm.data.policies.find((item) => item.id === chosen)
  const active = policy?.status === 'Active'
  const inPeriod = Boolean(policy && incident >= policy.start && incident <= policy.end)

  function submit(event: FormEvent) {
    event.preventDefault()
    crm.registerClaim({ policyId: chosen, peril, amount: Number(amount), note, incident, covered })
  }

  return (
    <form className="stack" onSubmit={submit}>
      <Field label="Policy">
        <select value={chosen} onChange={(event) => setChosen(event.target.value)} disabled={Boolean(policyId)}>
          {policies.map((item) => (
            <option key={item.id} value={item.id}>
              {item.number} · {who.customer(item.customerId)}
            </option>
          ))}
        </select>
      </Field>
      {policy ? (
        <p className="quiet">
          {policy.status} · {policy.line} · {policy.cover}. In force {formatDate(policy.start)} to {formatDate(policy.end)}. Sum insured{' '}
          {inr(policy.sumInsured)}.
          {active ? '' : ' This policy is not active.'}
          {inPeriod ? '' : ' The incident date is outside the policy period.'}
        </p>
      ) : null}
      <Field label="Incident date">
        <input type="date" value={incident} onChange={(event) => setIncident(event.target.value)} required />
      </Field>
      <Field label="Loss">
        <input value={peril} onChange={(event) => setPeril(event.target.value)} required />
      </Field>
      <Field label="Estimated amount (₹)">
        <input type="number" min={1} value={amount} onChange={(event) => setAmount(event.target.value)} required />
      </Field>
      <label className="check">
        <input type="checkbox" checked={covered} onChange={(event) => setCovered(event.target.checked)} />
        This incident is within the cover
      </label>
      <Field label="Note for the file">
        <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} />
      </Field>
      <button type="submit" className="btn primary">
        Register claim
      </button>
    </form>
  )
}

function RenewForm({ policyId }: { policyId: string }) {
  const crm = useCrm()
  const policy = crm.data.policies.find((item) => item.id === policyId)
  const [premium, setPremium] = useState(policy ? String(policy.premium) : '')
  const [mode, setMode] = useState<PayMode>('UPI')
  const [receipt, setReceipt] = useState('')
  if (!policy) return <p>Policy not found.</p>

  function submit(event: FormEvent) {
    event.preventDefault()
    crm.renewPolicy(policyId, { premium: Number(premium), mode, receipt })
  }

  return (
    <form className="stack" onSubmit={submit}>
      <p>
        Next term of <strong>{policy.number}</strong> starts on {policy.end}. The current term stays in force until then.
      </p>
      <Field label="Renewal premium (₹)">
        <input type="number" min={1} value={premium} onChange={(event) => setPremium(event.target.value)} required />
      </Field>
      <div className="grid-2">
        <Field label="Mode">
          <select value={mode} onChange={(event) => setMode(event.target.value as PayMode)}>
            {PAY_MODES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
        <Field label="Receipt">
          <input value={receipt} onChange={(event) => setReceipt(event.target.value)} required />
        </Field>
      </div>
      <button type="submit" className="btn primary">
        Bind next term
      </button>
    </form>
  )
}

function AgentForm() {
  const crm = useCrm()
  const [name, setName] = useState('')
  const [region, setRegion] = useState('West')
  const [phone, setPhone] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    crm.createAgent({ name, region, phone })
  }

  return (
    <form className="stack" onSubmit={submit}>
      <Field label="Name">
        <input value={name} onChange={(event) => setName(event.target.value)} required />
      </Field>
      <div className="grid-2">
        <Field label="Region">
          <select value={region} onChange={(event) => setRegion(event.target.value)}>
            {['West', 'South', 'North', 'East'].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
        <Field label="Mobile">
          <input value={phone} onChange={(event) => setPhone(event.target.value)} required />
        </Field>
      </div>
      <button type="submit" className="btn primary">
        Add agent
      </button>
    </form>
  )
}

function TicketForm() {
  const crm = useCrm()
  const [customerId, setCustomerId] = useState(crm.book.customers[0]?.id ?? '')
  const [kind, setKind] = useState<TicketKind>('Document')
  const [department, setDepartment] = useState<Department>('Support')
  const [subject, setSubject] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    crm.createTicket({ customerId, kind, subject, department })
  }

  return (
    <form className="stack" onSubmit={submit}>
      <Field label="Customer">
        <select value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
          {crm.book.customers.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid-2">
        <Field label="Request">
          <select value={kind} onChange={(event) => setKind(event.target.value as TicketKind)}>
            {TICKET_KINDS.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
        <Field label="Department">
          <select value={department} onChange={(event) => setDepartment(event.target.value as Department)}>
            {DEPARTMENTS.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="What the customer asked">
        <textarea value={subject} onChange={(event) => setSubject(event.target.value)} rows={3} required />
      </Field>
      <button type="submit" className="btn primary">
        Open ticket
      </button>
    </form>
  )
}
