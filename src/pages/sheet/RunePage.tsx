import { findRuneId } from '../../app/content.ts'
import { GameIcon, RuneLabel } from '../../components/ChampionIcon.tsx'
import { Txt } from '../../components/SpellText.tsx'
import type { RunePage } from '../../data/schema.ts'

/**
 * Page de runes complète, telle que décrite dans le guide, dans la forme qu'elle a en jeu :
 * la rune clé en grand en tête de l'arbre principal, puis les runes mineures reliées par un fil,
 * l'arbre secondaire et les fragments à côté.
 */
export function RunePageView({ page, note }: { page: RunePage; note?: string | undefined }) {
  return (
    <div className="runes">
      <p className="muted">
        <Txt>{page.when}</Txt>
      </p>
      {note && (
        <p className="runes__note">
          <Txt>{note}</Txt>
        </p>
      )}
      <div className="runes__trees">
        <div className="runes__tree">
          <p className="runes__treename">
            <RuneLabel name={page.primaryTree} />
          </p>
          <ul className="runes__path">
            <li className="runes__keystone">
              <span className="runes__disc">
                <GameIcon kind="runes" id={findRuneId(page.keystone)} />
              </span>
              <span>
                <strong>{page.keystone}</strong>
                <span className="runes__kind">Rune clé</span>
              </span>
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
          <ul className="runes__path">
            {page.secondary.map((r, i) => (
              <li key={i}>
                <RuneLabel name={r} />
              </li>
            ))}
          </ul>
          <p className="runes__treename runes__treename--shards">Fragments</p>
          <ul className="runes__shards">
            {page.shards.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
