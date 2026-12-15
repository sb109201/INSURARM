import { useState } from 'react'
import { daysUntil, formatDate, inr, matches } from '../format.ts'
import { names } from '../names.ts'
import { allows } from '../access.ts'
import { useCrm } from '../store.tsx'
import type { ReminderWindow } from '../types.ts'
import { Badge } from '../ui.tsx'

export function Renewals() {
  const crm = useCrm()
  const who = names(crm.data)
  const canLog = allows(crm.user, 'renewals.log')
  const canBind = allows(crm.user, 'policies.renew')
  const [window, setWindow] = useState<'All' | ReminderWindow>('All')
  const groups = crm.book.policies
    .filter((policy) => policy.status === 'Active')
    .map((policy) => ({
      policy,
      days: daysUntil(policy.end),
      open: crm.book.reminders
        .filter((reminder) => reminder.policyId === policy.id && reminder.status === 'Open')
        .sort((a, b) => a.window - b.window),
    }))
    .filter((group) => group.open.length > 0)
    .filter((group) => (window === 'All' ? true : group.open.some((reminder) => reminder.window === window)))
    .filter((group) => matches(crm.query, [group.policy.number, who.customer(group.policy.customerId), group.policy.line]))
    .sort((a, b) => a.days - b.days)

  const closed = crm.book.reminders.filter(
    (reminder) => reminder.window === 30 && (reminder.status === 'Renewed' || reminder.status === 'Lapsed'),
  )
  const renewed = closed.filter((reminder) => reminder.status === 'Renewed').length

  return (
    <div className="stack">
      <div className="strip">
        <span>
          Closed expiries: {renewed} renewed, {closed.length - renewed} lapsed
        </span>
        <span>Logging a call does not write the next term.</span>
      </div>
      <div className="filters">
        {(['All', 30, 15, 7] as const).map((item) => (
          <button key={item} type="button" className={window === item ? 'seg on' : 'seg'} onClick={() => setWindow(item)}>
            {item === 'All' ? 'All windows' : `${item} days`}
          </button>
        ))}
      </div>
      {groups.length === 0 ? (
        <p className="quiet panel pad">No open renewal calls in this window.</p>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Policy</th>
                <th>Customer</th>
                <th>Expires</th>
                <th>Windows</th>
                <th className="money">Premium</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => {
                const urgent = group.open[0]
                return (
                  <tr key={group.policy.id} className={group.days <= 7 ? 'urgent' : undefined}>
                    <td>
                      <button type="button" className="text-btn" onClick={() => crm.openFocus({ type: 'policy', id: group.policy.id })}>
                        {group.policy.number}
                      </button>
                      <small>{group.policy.line}</small>
                    </td>
                    <td>{who.customer(group.policy.customerId)}</td>
                    <td>
                      {formatDate(group.policy.end)}
                      <small>{group.days === 0 ? 'Due today' : `${group.days} days`}</small>
                    </td>
                    <td>
                      <span className="policy-pills">
                        {group.open.map((reminder) => (
                          <Badge key={reminder.id} value={`${reminder.window}-day`} />
                        ))}
                      </span>
                    </td>
                    <td className="money">{inr(group.policy.premium)}</td>
                    <td className="actions-cell">
                      {canLog && urgent ? (
                        <button type="button" className="btn ghost tiny" onClick={() => crm.completeReminder(urgent.id)}>
                          Log {urgent.window}-day call
                        </button>
                      ) : null}
                      {canBind ? (
                        <button type="button" className="btn primary tiny" onClick={() => crm.openModal({ type: 'renew', policyId: group.policy.id })}>
                          Renew
                        </button>
                      ) : null}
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
