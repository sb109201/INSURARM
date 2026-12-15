import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ask, suggestionsFor } from './ask.ts'
import { useCrm } from './store.tsx'

type Turn = { id: number; from: 'user' | 'assistant'; text: string }

const welcome: Turn = {
  id: 0,
  from: 'assistant',
  text: 'Ask about anyone or anything on this desk. I answer from the records you can see.',
}

export function Assistant() {
  const crm = useCrm()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [turns, setTurns] = useState<Turn[]>([welcome])

  useEffect(() => {
    setTurns([welcome])
    setDraft('')
  }, [crm.user.id])

  function send(question: string) {
    const text = question.trim()
    if (!text) return
    const answer = ask(text, crm.user, crm.book)
    setTurns((current) => [
      ...current,
      { id: current.length + 1, from: 'user', text },
      { id: current.length + 2, from: 'assistant', text: answer },
    ])
    setDraft('')
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    send(draft)
  }

  return (
    <div className="assistant">
      <button type="button" className="btn ghost ask-btn" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        Ask
      </button>
      {open ? (
        <section className="ask-panel" aria-label="Assistant">
          <header>
            <strong>Assistant</strong>
            <button type="button" className="btn ghost tiny" onClick={() => setOpen(false)}>
              Close
            </button>
          </header>
          <div className="ask-log">
            {turns.map((turn) => (
              <p key={turn.id} className={turn.from === 'user' ? 'ask-user' : 'ask-bot'}>
                {turn.text}
              </p>
            ))}
          </div>
          <div className="ask-chips">
            {suggestionsFor(crm.user).map((prompt) => (
              <button key={prompt} type="button" className="seg" onClick={() => send(prompt)}>
                {prompt}
              </button>
            ))}
          </div>
          <form className="ask-form" onSubmit={submit}>
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ask about a customer, claim, or policy"
              aria-label="Ask the assistant"
            />
            <button type="submit" className="btn primary">
              Send
            </button>
          </form>
        </section>
      ) : null}
    </div>
  )
}
