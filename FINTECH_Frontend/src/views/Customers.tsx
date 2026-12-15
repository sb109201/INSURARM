import { useState } from 'react'
import { daysUntil, formatDate, inr, matches } from '../format.ts'
import { names } from '../names.ts'
import { deskKind } from '../access.ts'
import { useCrm } from '../store.tsx'
import type { KycStatus, Line } from '../types.ts'
import { LINES } from '../types.ts'
import { Badge, Empty, LinePill, WhatsApp } from '../ui.tsx'

export function Customers() {
  const crm = useCrm()
  if (deskKind(crm.user) === 'agent') return <AgentCustomers />
  return <CustomerBook />
}

function AgentCustomers() {
  const crm = useCrm()
  const [kyc, setKyc] = useState<'All' | KycStatus>('All')
  const [product, setProduct] = useState<'All' | Line>('All')
  const [city, setCity] = useState('All')
  const cities = [...new Set(crm.book.customers.map((customer) => customer.city))].sort()
  const rows = crm.book.customers
    .filter((customer) => kyc === 'All' || customer.kyc === kyc)
    .filter((customer) => {
      if (product === 'All') return true
      return crm.book.policies.some(
        (policy) => policy.customerId === customer.id && policy.status === 'Active' && policy.line === product,
      )
    })
    .filter((customer) => city === 'All' || customer.city === city)
    .filter((customer) => matches(crm.query, [customer.name, customer.phone, customer.city, customer.kyc]))
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div className="stack">
      <div className="filters">
        <label className="filter-line">
          <span>KYC status</span>
          <select className="filter-select" value={kyc} onChange={(event) => setKyc(event.target.value as 'All' | KycStatus)}>
            <option value="All">All</option>
            <option>Pending</option>
            <option>Submitted</option>
            <option>Verified</option>
            <option>Rejected</option>
            <option>On hold</option>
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
        <label className="filter-line">
          <span>City</span>
          <select className="filter-select" value={city} onChange={(event) => setCity(event.target.value)}>
            <option>All</option>
            {cities.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
      </div>
      {rows.length === 0 ? (
        <Empty title="No customers in this filter">Customers appear here after a lead is converted.</Empty>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Mobile</th>
                <th>City</th>
                <th>KYC status</th>
                <th>Active policies</th>
                <th>Next renewal</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((customer) => {
                const policies = crm.book.policies.filter((policy) => policy.customerId === customer.id && policy.status === 'Active')
                const next = [...policies].sort((a, b) => a.end.localeCompare(b.end))[0]
                return (
                  <tr key={customer.id} onClick={() => crm.openFocus({ type: 'customer', id: customer.id })}>
                    <td>
                      <strong>{customer.name}</strong>
                    </td>
                    <td className="with-wa">
                      {customer.phone}
                      <WhatsApp phone={customer.phone} name={customer.name} />
                    </td>
                    <td>{customer.city}</td>
                    <td>
                      <Badge value={customer.kyc} />
                    </td>
                    <td>{policies.length}</td>
                    <td>{next ? `${formatDate(next.end)} · ${daysUntil(next.end)} days` : '—'}</td>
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

function CustomerBook() {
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
