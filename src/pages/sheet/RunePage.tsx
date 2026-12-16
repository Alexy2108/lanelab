import { RuneLabel } from '../../components/ChampionIcon.tsx'
import type { RunePage } from '../../data/schema.ts'

/** Page de runes complète, telle que décrite dans le guide. */
export function RunePageView({ page, note }: { page: RunePage; note?: string | undefined }) {
  return (
    <div className="runes">
      <p className="muted">{page.when}</p>
      {note && <p className="runes__note">{note}</p>}
      <div className="runes__trees">
        <div className="runes__tree">
          <p className="runes__treename">
            <RuneLabel name={page.primaryTree} />
          </p>
          <ul>
            <li className="runes__keystone">
              <RuneLabel name={page.keystone} strong />
            </li>
            {page.primary.map((r, i) => (
              <li key={i}>
                <RuneLabel name={r} />
              </li>
            ))}
          </ul>
        </div>
        <div className="runes__tree">
          <p className="runes__treename">
            <RuneLabel name={page.secondaryTree} />
          </p>
          <ul>
            {page.secondary.map((r, i) => (
              <li key={i}>
                <RuneLabel name={r} />
              </li>
            ))}
          </ul>
          <p className="runes__treename runes__treename--shards">Fragments</p>
          <ul>
            {page.shards.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
