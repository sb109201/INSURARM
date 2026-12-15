import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useCrm } from './store.tsx'
import { GOV_IDS } from './types.ts'
import type { GovIdKind } from './types.ts'
import { Field } from './ui.tsx'

export function KycForm({ kind, id }: { kind: 'lead' | 'customer'; id: string }) {
  const crm = useCrm()
  const person =
    kind === 'lead'
      ? crm.data.leads.find((item) => item.id === id)
      : crm.data.customers.find((item) => item.id === id)
  const [idKind, setIdKind] = useState<GovIdKind>('PAN')
  const [fileName, setFileName] = useState('')
  const [consent, setConsent] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    document.title = person ? `KYC · ${person.name}` : 'KYC · Pyro'
  }, [person])

  if (!person) {
    return (
      <main className="kyc-page">
        <section className="kyc-card">
          <h1>KYC form</h1>
          <p>This link does not match a person on this desk.</p>
        </section>
      </main>
    )
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!fileName || !consent) return
    crm.submitGovId({ type: kind, id }, { kind: idKind, fileName })
    setDone(true)
  }

  return (
    <main className="kyc-page">
      <form className="kyc-card stack" onSubmit={submit}>
        <p className="quiet">Pyro Insurance</p>
        <h1>KYC for {person.name}</h1>
        <p>Upload one government ID. Aadhaar is not collected. Only the document name is kept on this desk.</p>
        {person.kyc === 'Rejected' || person.kyc === 'On hold' ? (
          <p>
            Your KYC was {person.kyc === 'Rejected' ? 'rejected' : 'put on hold'}.
            {person.kycReason ? ` ${person.kycReason}.` : ''} Please submit the form again.
          </p>
        ) : null}
        {person.kyc === 'Submitted' && !done ? (
          <p className="quiet">This form is with the claims officer. You can replace the document.</p>
        ) : null}
        {person.govId ? (
          <p className="quiet">
            Already received: {person.govId.kind} · {person.govId.fileName}. You can replace it.
          </p>
        ) : null}
        {done ? (
          <p>Received. The claims officer will check {person.name}’s {idKind}.</p>
        ) : (
          <>
            <Field label="Government ID">
              <select value={idKind} onChange={(event) => setIdKind(event.target.value as GovIdKind)}>
                {GOV_IDS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Upload the document">
              <input
                type="file"
                accept="image/*,.pdf"
                required
                onChange={(event) => setFileName(event.target.files?.[0]?.name ?? '')}
              />
            </Field>
            <label className="check">
              <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required />
              I agree that Pyro may use this ID to verify KYC for an insurance proposal.
            </label>
            <button type="submit" className="btn primary" disabled={!fileName || !consent}>
              Submit ID
            </button>
          </>
        )}
      </form>
    </main>
  )
}
