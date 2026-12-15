import type { Data } from './types.ts'

export const TARGET_LINE = 0.75

export type TeamRow = {
  region: string
  agents: string[]
  premium: number
  target: number
  rate: number
  below: boolean
}

export function teamBoard(data: Data): TeamRow[] {
  const regions = new Map<string, { agents: string[]; premium: number; target: number }>()
  for (const agent of data.agents) {
    const premium = data.policies
      .filter((policy) => policy.agentId === agent.id && policy.status === 'Active')
      .reduce((sum, policy) => sum + policy.premium, 0)
    const current = regions.get(agent.region) ?? { agents: [], premium: 0, target: 0 }
    current.agents.push(agent.name)
    current.premium += premium
    current.target += agent.target
    regions.set(agent.region, current)
  }
  return [...regions.entries()]
    .map(([region, row]) => {
      const rate = row.target > 0 ? row.premium / row.target : 0
      return {
        region,
        agents: row.agents,
        premium: row.premium,
        target: row.target,
        rate,
        below: rate < TARGET_LINE,
      }
    })
    .sort((a, b) => b.rate - a.rate || a.region.localeCompare(b.region))
}
