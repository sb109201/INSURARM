import type { Line } from './types.ts'

export const TODAY = '2026-12-14'

export function parseISO(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1)
}

export function daysUntil(iso: string) {
  return Math.round((parseISO(iso).getTime() - parseISO(TODAY).getTime()) / 86_400_000)
}

export function addDays(iso: string, days: number) {
  const dt = parseISO(iso)
  dt.setDate(dt.getDate() + days)
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const d = String(dt.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addYears(iso: string, years: number) {
  const dt = parseISO(iso)
  dt.setFullYear(dt.getFullYear() + years)
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const d = String(dt.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function formatDate(iso: string) {
  return parseISO(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function formatWhen(iso: string) {
  const [date, time] = iso.split('T')
  return time ? `${formatDate(date ?? iso)} · ${time}` : formatDate(iso)
}

export function formatLong(iso: string) {
  return parseISO(iso).toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export function inr(amount: number) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount)
}

export function inrCompact(amount: number) {
  const abs = Math.abs(amount)
  const sign = amount < 0 ? '-' : ''
  if (abs >= 1_00_00_000) return `${sign}₹${(abs / 1_00_00_000).toFixed(2)} Cr`
  if (abs >= 1_00_000) return `${sign}₹${(abs / 1_00_000).toFixed(2)} L`
  return inr(amount)
}

export function pct(rate: number) {
  return `${Math.round(rate * 100)}%`
}

export function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`
}

export function stamp() {
  const now = new Date()
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  return `${TODAY}T${hh}:${mm}`
}

export function maskPan(input: string) {
  const pan = input.toUpperCase().replace(/\s/g, '')
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) return null
  return `XXXXX${pan.slice(5)}`
}

export function normalizePhone(input: string) {
  const digits = input.replace(/\D/g, '')
  const ten =
    digits.length === 12 && digits.startsWith('91')
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith('0')
        ? digits.slice(1)
        : digits
  if (!/^[6-9]\d{9}$/.test(ten)) return null
  return `+91 ${ten.slice(0, 5)} ${ten.slice(5)}`
}

export function toneFor(value: string) {
  switch (value) {
    case 'Active':
    case 'Paid':
    case 'Verified':
    case 'Accepted':
    case 'Approved':
    case 'Settled':
    case 'Converted':
    case 'Renewed':
    case 'Policy issued':
    case 'Resolved':
      return 'good'
    case 'Issued':
    case 'Sent':
    case 'Contacted':
    case 'Follow-up':
    case 'Quoted':
    case 'Due':
    case 'Initiated':
    case 'Documents pending':
    case 'Submitted to insurer':
    case 'Under review':
    case 'Approval pending':
    case 'Submitted':
    case 'Document check':
    case 'Insurer review':
    case 'More information':
    case 'Assigned':
    case 'Waiting':
    case 'On hold':
    case 'Task':
    case 'Call and quote':
    case 'Pending':
    case 'Accrued':
    case 'Payable':
    case 'Open':
      return 'wait'
    case 'At risk':
    case 'Overdue':
    case 'Rejected':
    case 'Declined':
    case 'Lost':
    case 'Expired':
    case 'Cancelled':
    case 'Lapsed':
    case 'Refunded':
      return 'bad'
    case 'HNI':
    case 'Draft':
    case 'New':
    case 'SME':
      return 'accent'
    default:
      return 'muted'
  }
}

export function matches(query: string, parts: Array<string | number | undefined>) {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return parts.some((part) => String(part ?? '').toLowerCase().includes(needle))
}

export function lineCode(line: Line) {
  switch (line) {
    case 'Motor':
      return 'MOT'
    case 'Health':
      return 'HLT'
    case 'Life':
      return 'LIF'
    case 'Home':
      return 'HOM'
    case 'Commercial':
      return 'COM'
  }
}

export function greeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}
