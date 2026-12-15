import { inrCompact, pct } from '../format.ts'
import { teamBoard } from '../teams.ts'
import type { Data } from '../types.ts'
import { PROGRESS_LABEL, targetTone } from '../ui.tsx'

export function Leaderboard({ data }: { data: Data }) {
  const board = teamBoard(data)
  const short = board.filter((team) => team.below)

  return (
    <section className="panel">
      <header className="panel-head">
        <h2>Leaderboard</h2>
        <span className="quiet">In-force premium against each team’s target. The mark is 75%.</span>
      </header>
      <ol className="board">
        {board.map((team, index) => {
          const tone = targetTone(team.premium, team.target, team.below ? 'soon' : undefined)
          return (
          <li key={team.region} className={team.below ? 'short' : ''}>
            <b>{index + 1}</b>
            <div>
              <strong>
                {team.region}
                {team.below ? <span className="flag">Below 75%</span> : null}
              </strong>
              <small>{team.agents.join(', ')}</small>
            </div>
            <div className="track" aria-label={`${inrCompact(team.premium)} of ${inrCompact(team.target)}, ${PROGRESS_LABEL[tone]}`}>
              <span className={`fill ${tone}`} style={{ width: `${Math.min(100, team.rate * 100)}%` }} />
              <span className="line" />
            </div>
            <em>
              {pct(team.rate)} · {PROGRESS_LABEL[tone]}
              <small>
                {inrCompact(team.premium)} / {inrCompact(team.target)}
              </small>
            </em>
          </li>
          )
        })}
      </ol>
      {short.map((team) => (
        <article className="mail" key={team.region}>
          <header>
            <strong>Email to the sales manager</strong>
            <span>{team.region} is below 75%</span>
          </header>
          <p>
            {team.region} is at {pct(team.rate)} of its {inrCompact(team.target)} target, with {inrCompact(team.premium)} in
            force. {team.agents.join(' and ')} {team.agents.length === 1 ? 'is' : 'are'} on this team.
          </p>
        </article>
      ))}
    </section>
  )
}
