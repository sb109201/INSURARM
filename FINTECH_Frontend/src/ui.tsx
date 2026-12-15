import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { toneFor } from './format.ts'
import { whatsappChat } from './whatsapp.ts'

export function WhatsApp({ phone, name }: { phone: string; name: string }) {
  const href = whatsappChat(phone)
  if (!href) return null
  return (
    <a
      className="wa"
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={`WhatsApp ${name}`}
      onClick={(event) => event.stopPropagation()}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3a8.5 8.5 0 0 0-7.4 12.6L3.5 20.5l5-1.3A8.5 8.5 0 1 0 12 3zm4.2 11.4c-.2.5-1 .9-1.4 1-.4.1-.8.2-2.4-.5-2-.8-3.3-2.8-3.4-3-.1-.1-.8-.9-.8-1.8s.5-1.3.7-1.5.4-.3.6-.3h.4c.1 0 .3 0 .5.4.2.5.6 1.6.7 1.7.1.1.1.3 0 .4-.1.2-.2.3-.3.5-.1.1-.2.3-.1.4.1.2.6 1 1.3 1.6.9.8 1.6 1 1.8 1.1.2.1.4.1.5-.1.1-.2.6-.7.8-.9.2-.2.3-.2.5-.1.2.1 1.3.6 1.5.7.2.1.3.2.4.3.1.2.1.6-.1 1.1z" />
      </svg>
    </a>
  )
}

export function Badge({ value }: { value: string }) {
  return <span className={`badge ${toneFor(value)}`}>{value}</span>
}

export const LEAD_PROGRESS = ['New', 'Contacted', 'Follow-up', 'Quoted', 'Converted'] as const

export function TaskProgress({ steps, current }: { steps: readonly string[]; current: string }) {
  const stopped = current === 'Lost'
  const at = steps.indexOf(current)
  return (
    <ol className={stopped ? 'steps stopped' : 'steps'} aria-label={stopped ? 'Lost' : `${current}`}>
      {steps.map((step, index) => {
        const state = stopped ? 'stop' : index < at ? 'done' : index === at ? 'now' : 'wait'
        return (
          <li key={step} className={state} aria-current={state === 'now' ? 'step' : undefined}>
            <span className="dot" />
            <span>{step}</span>
          </li>
        )
      })}
    </ol>
  )
}

export function StagePages<T extends string>({
  label,
  stages,
  value,
  onChange,
  count,
}: {
  label: string
  stages: readonly { id: T; label: string }[]
  value: T
  onChange: (id: T) => void
  count: (id: T) => number
}) {
  return (
    <label className="filter-line">
      <span>{label}</span>
      <select className="filter-select" value={value} onChange={(event) => onChange(event.target.value as T)}>
        {stages.map((stage) => (
          <option key={stage.id} value={stage.id}>
            {stage.label} ({count(stage.id)})
          </option>
        ))}
      </select>
    </label>
  )
}

export function firstStage<T extends string>(stages: readonly { id: T }[], count: (id: T) => number) {
  return stages.find((stage) => count(stage.id) > 0)?.id ?? stages[0].id
}

export function LinePill({ line }: { line: string }) {
  return <span className={`pill line-${line.toLowerCase()}`}>{line}</span>
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children ? <p>{children}</p> : null}
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}

export function Overlay({
  title,
  onClose,
  variant,
  children,
}: {
  title: string
  onClose: () => void
  variant: 'modal' | 'drawer'
  children: ReactNode
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className={`backdrop ${variant === 'drawer' ? 'is-drawer' : 'is-modal'}`}
      onMouseDown={onClose}
    >
      <div
        className={variant === 'drawer' ? 'drawer' : 'modal'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="overlay-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="overlay-head">
          <h2 id="overlay-title">{title}</h2>
          <button type="button" className="btn ghost tiny" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="overlay-body">{children}</div>
      </div>
    </div>
  )
}

export type ProgressTone = 'progress' | 'done' | 'soon' | 'late' | 'rejected' | 'none'

export const PROGRESS_LABEL: Record<ProgressTone, string> = {
  progress: 'In progress',
  done: 'Done',
  soon: 'Due soon',
  late: 'Overdue',
  rejected: 'Rejected',
  none: 'None',
}

export function targetTone(done: number, goal: number, hint?: 'soon' | 'late'): ProgressTone {
  if (goal <= 0 && done <= 0) return 'none'
  if (goal > 0 && done >= goal) return 'done'
  if (hint === 'late') return 'late'
  if (hint === 'soon') return 'soon'
  return 'progress'
}

export function Meter({
  label,
  done,
  goal,
  text,
  tone,
}: {
  label: string
  done: number
  goal: number
  text: string
  tone: ProgressTone
}) {
  const width = goal > 0 ? Math.min(100, Math.round((done / goal) * 100)) : 0
  return (
    <li className="bar-row">
      <span>{label}</span>
      <span className="track">
        <span className={`fill ${tone}`} style={{ width: tone === 'none' ? '0%' : `${width}%` }} />
      </span>
      <b>
        {text} · {PROGRESS_LABEL[tone]}
      </b>
    </li>
  )
}

export function StepTrack({ label, steps }: { label: string; steps: { id: string; text: string; tone: ProgressTone }[] }) {
  return (
    <ol className="steps" aria-label={label}>
      {steps.map((step) => (
        <li key={step.id} className={step.tone}>
          <span className="dot" />
          <span>
            {step.text} · {PROGRESS_LABEL[step.tone]}
          </span>
        </li>
      ))}
    </ol>
  )
}
