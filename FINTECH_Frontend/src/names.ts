import type { Data } from './types.ts'

export function names(data: Data) {
  return {
    agent: (id?: string) => data.agents.find((item) => item.id === id)?.name ?? '—',
    customer: (id?: string) => data.customers.find((item) => item.id === id)?.name ?? '—',
    insurer: (id?: string) => data.insurers.find((item) => item.id === id)?.name ?? '—',
    product: (id?: string) => data.products.find((item) => item.id === id)?.name ?? '—',
    user: (id?: string) => data.users.find((item) => item.id === id)?.name ?? '—',
    policy: (id?: string) => data.policies.find((item) => item.id === id),
    quote: (id?: string) => data.quotations.find((item) => item.id === id),
  }
}
