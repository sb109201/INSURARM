import type { Role, User, View } from './types.ts'

export const PERMISSIONS = [
  'users.manage',
  'users.view',
  'leads.create',
  'leads.assign',
  'leads.view_team',
  'leads.view_own',
  'customers.view',
  'customers.edit',
  'kyc.verify',
  'quotes.manage',
  'quotes.view',
  'proposals.submit',
  'proposals.manage',
  'policies.view',
  'policies.issue_record',
  'policies.endorse',
  'policies.renew',
  'policies.cancel',
  'claims.register',
  'claims.review',
  'claims.view',
  'payments.record',
  'payments.view',
  'payments.reconcile',
  'commissions.view',
  'commissions.manage',
  'tickets.manage',
  'renewals.log',
] as const

export type Permission = (typeof PERMISSIONS)[number]

const GRANTS: Record<Role, readonly Permission[]> = {
  Admin: PERMISSIONS,
  'Sales Manager': [
    'users.view',
    'leads.create',
    'leads.assign',
    'leads.view_team',
    'customers.view',
    'quotes.view',
    'policies.view',
    'claims.view',
    'payments.view',
    'commissions.view',
    'renewals.log',
  ],
  Agent: [
    'leads.create',
    'leads.view_own',
    'customers.view',
    'customers.edit',
    'quotes.manage',
    'proposals.submit',
    'policies.view',
    'policies.endorse',
    'policies.renew',
    'claims.register',
    'payments.record',
    'payments.view',
    'commissions.view',
    'renewals.log',
  ],
  Operations: [
    'customers.view',
    'customers.edit',
    'kyc.verify',
    'quotes.view',
    'proposals.manage',
    'policies.view',
    'policies.issue_record',
    'policies.endorse',
    'payments.view',
  ],
  'Claims Officer': ['customers.view', 'policies.view', 'claims.register', 'claims.review', 'claims.view'],
}

export function allows(user: User, code: Permission) {
  return user.roles.some((role) => GRANTS[role].includes(code))
}

export function roleLabel(user: User) {
  return user.roles.join(' · ')
}

export function hintFor(user: User) {
  const role = user.roles[0]
  switch (role) {
    case 'Admin':
      return 'The one admin. Employees, products, and the full book.'
    case 'Sales Manager':
      return 'Your team’s leads, follow-ups, and conversions.'
    case 'Agent':
      return 'Only the leads and customers assigned to you.'
    case 'Operations':
      return 'Proposal checks and policy recording. The insurer still decides the risk.'
    case 'Claims Officer':
      return 'KYC checks, claim files, and the policies those files need.'
    default:
      return 'Permissions follow the roles on this account.'
  }
}

export type DeskKind = 'org' | 'sales' | 'agent' | 'ops' | 'claims' | 'support'

export function deskKind(user: User): DeskKind {
  if (allows(user, 'users.manage')) return 'org'
  if (allows(user, 'leads.view_team')) return 'sales'
  if (allows(user, 'leads.view_own')) return 'agent'
  if (allows(user, 'proposals.manage')) return 'ops'
  if (allows(user, 'claims.review')) return 'claims'
  return 'support'
}

export function canSee(view: View, user: User) {
  switch (view) {
    case 'desk':
      return true
    case 'leads':
      return allows(user, 'leads.view_own') || allows(user, 'leads.view_team') || allows(user, 'leads.create')
    case 'customers':
      return allows(user, 'customers.view')
    case 'quotes':
      return allows(user, 'quotes.manage') || allows(user, 'quotes.view')
    case 'proposals':
      return allows(user, 'proposals.manage') || allows(user, 'proposals.submit') || allows(user, 'leads.view_team')
    case 'policies':
      return allows(user, 'policies.view')
    case 'premiums':
      return allows(user, 'payments.view')
    case 'claims':
      return allows(user, 'claims.view') || allows(user, 'claims.review') || allows(user, 'claims.register')
    case 'renewals':
      return allows(user, 'renewals.log') || allows(user, 'policies.renew') || allows(user, 'leads.view_team')
    case 'tickets':
      return allows(user, 'tickets.manage')
    case 'followups':
      return allows(user, 'leads.view_own') || allows(user, 'leads.view_team') || allows(user, 'leads.create')
    case 'reports':
      return (
        allows(user, 'users.manage') ||
        allows(user, 'leads.view_team') ||
        allows(user, 'leads.view_own') ||
        allows(user, 'claims.review')
      )
    case 'team':
      return allows(user, 'users.manage') || allows(user, 'commissions.manage') || allows(user, 'leads.view_team')
    default:
      return false
  }
}
