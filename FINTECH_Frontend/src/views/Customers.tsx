import { inr, matches } from '../format.ts'
import { names } from '../names.ts'
import { useCrm } from '../store.tsx'
import { Badge, Empty, LinePill, WhatsApp } from '../ui.tsx'

export function Customers() {
  const crm = useCrm()
  const who = names(crm.data)
  const rows = crm.book.customers
    .filter((customer) => matches(crm.query, [customer.name, customer.phone, customer.city, customer.email, customer.segment, customer.kyc]))
    .sort((a, b) => a.name.localeCompare(b.name))

  return rows.length === 0 ? (
    <Empty title="No customers in this book">Customers are created when a lead is converted and consent is recorded.</Empty>
  ) : (
    <div className="table-wrap panel">
      <table>
        <thead>
          <tr>
            <th>Customer</th>
            <th>Segment</th>
            <th>KYC</th>
            <th>Advisor</th>
            <th>Policies</th>
            <th className="money">In-force premium</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((customer) => {
            const policies = crm.book.policies.filter((policy) => policy.customerId === customer.id && policy.status === 'Active')
            const premium = policies.reduce((sum, policy) => sum + policy.premium, 0)
            return (
              <tr key={customer.id} onClick={() => crm.openFocus({ type: 'customer', id: customer.id })}>
                <td>
                  <strong>{customer.name}</strong>
                  <small className="with-wa">
                    {customer.city} · {customer.phone}
                    <WhatsApp phone={customer.phone} name={customer.name} />
                  </small>
                </td>
                <td>
                  <Badge value={customer.segment} />
                </td>
                <td>
                  <Badge value={customer.kyc} />
                </td>
                <td>{who.agent(customer.agentId)}</td>
                <td>
                  <span className="policy-pills">
                    {policies.length === 0
                      ? '—'
                      : policies.map((policy) => <LinePill key={policy.id} line={policy.line} />)}
                  </span>
                </td>
                <td className="money">{premium ? inr(premium) : '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
