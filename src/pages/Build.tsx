/** Build selon la game : runes, sorts d'invocateur et objets d'après l'équipe adverse et la tournure de la partie. */
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { MINE, championName, findSource, isMine, knownChampion, roleOf, summonerName, useBundle, useLearn } from '../app/content.ts'
import { keepInUrl, navigate } from '../app/router.ts'
import { ChampionIcon, ItemLabel, SummonerLabel } from '../components/ChampionIcon.tsx'
import { EnemyPicks } from '../components/EnemyPicks.tsx'
import type { Picks } from '../components/EnemyPicks.tsx'
import { Icon } from '../components/Icon.tsx'
import { Page } from '../components/Shell.tsx'
import { SpellScope, Txt } from '../components/SpellText.tsx'
import { Bullets, Dialog, EmptyState, LoadError, SectionTitle, Segmented, Skeleton } from '../components/ui.tsx'
import type { ChampionBundle } from '../data/app-types.ts'
import type { Guide, Matchup, Otp, Situation } from '../data/schema.ts'
import { joinNames } from '../lib/draft.ts'
import { runeVariant } from '../lib/format.ts'
import { buildRoute, findSheet } from '../lib/lane.ts'
import type { LaneEntry } from '../lib/lane.ts'
import { ALLY_SITUATIONS, detect, ENEMY_SITUATIONS, planBase, planBuild, SITUATION_LABELS } from '../lib/plan.ts'
import type { Pace, Plan, PlannedItem, Why } from '../lib/plan.ts'
import { NotFoundPage } from './NotFound.tsx'
import { RunePageView } from './sheet/RunePage.tsx'

interface Choices {
  picks: Picks
  /** Situations corrigées à la main : l'emporte sur ce qui est reconnu. */
  forced: Partial<Record<Situation, boolean>>
  pace: Pace
}

/** Derniers choix, gardés en mémoire pour les retrouver en revenant d'une fiche ou d'un autre champion. */
let last: Choices = { picks: { enemies: [] }, forced: {}, pace: 'even' }

const PACES: readonly { value: Pace; label: string }[] = [
  { value: 'ahead', label: 'En avance' },
  { value: 'even', label: 'À égalité' },
  { value: 'behind', label: 'En retard' },
]

export interface BuildPageProps {
  me: string
  vs?: readonly string[] | undefined
  lane?: string | undefined
  sup?: string | undefined
}

/** Picks donnés par l'adresse. L'adversaire de lane en fait partie même s'il n'est pas dans la liste. */
function picksFrom({ me, vs = [], lane, sup }: BuildPageProps): Picks {
  const role = roleOf(me)
  const known = (id: string | undefined): id is string => id !== undefined && id !== me && knownChampion(id)
  const support = role === 'adc' && known(sup) ? sup : undefined
  const direct = known(lane) && lane !== support ? lane : undefined
  const enemies = [...new Set([direct, support, ...vs].filter(known))].slice(0, 5)
  return { enemies, ...(direct && { lane: direct }), ...(support && { support }) }
}

/** Amène le champion choisi dans la partie visible de la rangée, sans faire bouger la page. */
function showPressed(row: HTMLElement | null) {
  const chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]')
  if (row && chip) row.scrollLeft = chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2
}

export function BuildPage(props: BuildPageProps) {
  const { me } = props
  const { data: bundle, error } = useBundle(me)
  const { data: learn } = useLearn()
  const [choices, setChoices] = useState<Choices>(() => {
    const picks = picksFrom(props)
    return picks.enemies.length > 0 ? { ...last, forced: {}, picks } : { ...last, picks: picksFrom({ me, vs: last.picks.enemies, lane: last.picks.lane, sup: last.picks.support }) }
  })
  if (!isMine(me)) return <NotFoundPage />

  const update = (change: Partial<Choices>) => {
    const next = { ...choices, ...change }
    last = next
    setChoices(next)
    keepInUrl(buildRoute(me, next.picks))
  }
  const role = roleOf(me)!
  const { picks, forced, pace } = choices

  return (
    <Page title="Build selon la game" back={{ name: 'champion', id: me }}>
      <div className="stack stack--l">
        <section aria-label="Je joue">
          <div className="chips" role="group" aria-label="Je joue" ref={showPressed}>
            {MINE.map(({ id }) => (
              <button
                type="button"
                key={id}
                className="chip chip--champ"
                aria-pressed={id === me}
                onClick={() => id !== me && navigate(buildRoute(id, roleOf(id) === role ? picks : { enemies: picks.enemies }), { replace: true })}
              >
                <ChampionIcon id={id} size={1.25} />
                {championName(id)}
              </button>
            ))}
          </div>
        </section>

        <EnemyPicks
          role={role}
          me={me}
          picks={picks}
          // De nouveaux picks relisent l'équipe : les corrections à la main ne valent plus.
          onChange={(next) => update({ picks: next, forced: {} })}
          hint={role === 'mid' ? 'Marque ton vis-à-vis pour partir de sa fiche.' : 'Marque leur ADC et leur support pour partir de leurs fiches.'}
        />

        {error ? (
          <LoadError />
        ) : !bundle || !learn ? (
          <Skeleton kind="article" />
        ) : !bundle.guide ? (
          <EmptyState title="Bientôt" icon="learn">
            Le guide de {championName(me)} n'est pas encore là.
          </EmptyState>
        ) : (
          <SpellScope me={me} enemies={picks.enemies}>
            <Advice bundle={bundle} guide={bundle.guide} draft={learn.draft} picks={picks} forced={forced} pace={pace} update={update} />
          </SpellScope>
        )}
      </div>
    </Page>
  )
}

interface AdviceProps extends Choices {
  bundle: ChampionBundle
  guide: Guide
  draft: Parameters<typeof detect>[2]
  update: (change: Partial<Choices>) => void
}

function Advice({ bundle, guide, draft, picks, forced, pace, update }: AdviceProps) {
  const { otp } = bundle
  const detected = useMemo(() => detect(picks.enemies, guide.role, draft), [picks.enemies, guide.role, draft])
  const isOn = (s: Situation) => forced[s] ?? detected.get(s)?.on ?? false
  // « Mes alliés sont tous AD » ne s'affiche que si un OTP change quelque chose pour ça.
  const allies = ALLY_SITUATIONS.filter((s) => otp?.rules.some((r) => r.when === s))
  const shown: Situation[] = [...ENEMY_SITUATIONS, ...allies]
  const active = new Set<Situation>([...shown.filter(isOn), ...(pace === 'even' ? [] : [pace])])

  const lane: LaneEntry[] =
    guide.role === 'mid'
      ? picks.lane ? [{ role: 'mid', enemy: picks.lane }] : []
      : [...(picks.lane ? [{ role: 'adc' as const, enemy: picks.lane }] : []), ...(picks.support ? [{ role: 'support' as const, enemy: picks.support }] : [])]
  const sheets = lane.flatMap((entry) => findSheet(bundle, entry) ?? [])
  const plan = planBuild({ guide, otp, base: planBase(guide, sheets), enemies: picks.enemies, active, detected })

  return (
    <>
      <section aria-labelledby="plan-team">
        <SectionTitle id="plan-team">Leur équipe</SectionTitle>
        <div className="situations" role="group" aria-labelledby="plan-team">
          {shown.map((s) => (
            <button type="button" key={s} className="chip" aria-pressed={isOn(s)} onClick={() => update({ forced: { ...forced, [s]: !isOn(s) } })}>
              {SITUATION_LABELS[s]}
            </button>
          ))}
        </div>
        <p className="muted small plan__hint">
          {picks.enemies.length > 0 ? 'Cochées d’après leurs picks. Touche pour corriger.' : 'Ajoute leurs picks : les cases se cochent toutes seules. Tu peux aussi les cocher à la main.'}
        </p>
        <Segmented label="Où en est la partie" value={pace} options={PACES} onChange={(value) => update({ pace: value })} />
      </section>

      <PlanCard plan={plan} sheets={sheets} />

      {otp && <OtpBlock otp={otp} />}
    </>
  )
}

/** « Tanks · Ornn, Sion » : la situation, et qui la crée. */
function whyLabel({ rule, enemies }: Why): string {
  const names = enemies.map(championName)
  if (!rule.when) return `Contre ${joinNames(names)}`
  const label = SITUATION_LABELS[rule.when]
  return names.length > 0 && names.length < 4 ? `${label} · ${names.join(', ')}` : label
}

/** Pourquoi cette ligne : une étiquette par situation, et l'explication de la plus importante. */
function Reason({ why }: { why: Why[] }) {
  const [first] = why
  if (!first) return null
  return (
    <div className={`why${first.kept ? ' why--kept' : ''}`}>
      <p className="why__tags">
        {why.map((w, i) => (
          <span key={i}>{whyLabel(w)}</span>
        ))}
      </p>
      <p>
        <Txt>{first.rule.why}</Txt>
        {first.rule.basis === 'logic' && <span className="why__basis"> Conseil général, pas une habitude d'OTP relevée.</span>}
      </p>
    </div>
  )
}

function LaneOrigin({ enemy }: { enemy: string | undefined }) {
  return enemy ? <p className="setup__sub">Pour ta lane contre {championName(enemy)}</p> : null
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="setup__row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

const changed = (item: PlannedItem) => item.why.some((w) => !w.kept)

function PlanCard({ plan, sheets }: { plan: Plan; sheets: Matchup[] }) {
  const [runesOpen, setRunesOpen] = useState(false)
  const { page } = plan.runes
  // Les ajustements écrits dans la fiche valent pour son build, pas pour un autre.
  const notes = sheets.flatMap((s) => (s.setup.buildNote && s.setup.build === plan.build.value.id ? [{ enemy: s.enemy, text: s.setup.buildNote }] : []))
  const moved = changed(plan.boots) || plan.items.some(changed)
  return (
    <section className="essentials plan" aria-labelledby="plan-title">
      <h2 className="essentials__setup" id="plan-title">
        Ton build
      </h2>
      <dl className="setup">
        <Row label="Runes">
          <button type="button" className="setup__runes" onClick={() => setRunesOpen(true)} aria-haspopup="dialog">
            <span>
              <strong>{page.keystone}</strong>
              {runeVariant(page) && <span className="muted"> · {runeVariant(page)}</span>}
              <span className="setup__sub">
                {page.primaryTree} + {page.secondaryTree}
              </span>
            </span>
            <Icon name="chevronRight" size={1} />
          </button>
          <LaneOrigin enemy={plan.runes.lane} />
          <Reason why={plan.runes.why.filter((w) => !w.rule.build)} />
          <Dialog open={runesOpen} onClose={() => setRunesOpen(false)} title={`Runes : ${page.name}`}>
            <RunePageView page={page} />
          </Dialog>
        </Row>
        <Row label="Sorts">
          <div className="setup__inline">
            <SummonerLabel id={plan.summoners.value[0]} />
            <span className="setup__inline">
              <span className="setup__plus" aria-hidden="true">
                +
              </span>
              <SummonerLabel id={plan.summoners.value[1]} />
            </span>
          </div>
          <LaneOrigin enemy={plan.summoners.lane} />
          <Reason why={plan.summoners.why} />
        </Row>
        <Row label="Départ">
          <div className="setup__inline">
            {plan.start.value.items.map((item, i) => (
              <span className="setup__inline" key={i}>
                {i > 0 && (
                  <span className="setup__plus" aria-hidden="true">
                    +
                  </span>
                )}
                <ItemLabel name={item} />
              </span>
            ))}
          </div>
          <LaneOrigin enemy={plan.start.lane} />
          <Reason why={plan.start.why.filter((w) => !w.rule.build)} />
        </Row>
        <Row label="Build">
          <p className="plan__name">{plan.build.value.name}</p>
          <LaneOrigin enemy={plan.build.lane} />
          <Reason why={plan.build.why} />
          <ol className="setup__build plan__items">
            {plan.items.map((item, i) => (
              <li key={item.name} className={changed(item) ? 'is-new' : undefined}>
                <span className="plan__item">
                  <span className="setup__step num" aria-hidden="true">
                    {i + 1}
                  </span>
                  <ItemLabel name={item.name} />
                </span>
                <Reason why={item.why} />
              </li>
            ))}
          </ol>
          {plan.later.length > 0 && (
            <p className="setup__sub">Si la partie dure : {joinNames(plan.later.map((i) => i.name))}.</p>
          )}
        </Row>
        <Row label="Bottes">
          <p className={`plan__item${changed(plan.boots) ? ' is-new' : ''}`}>
            <ItemLabel name={plan.boots.name} />
          </p>
          <Reason why={plan.boots.why} />
        </Row>
        {notes.length > 0 && (
          <Row label="Ta lane">
            {notes.map((note) => (
              <p className="setup__note" key={note.enemy}>
                <strong>Contre {championName(note.enemy)} : </strong>
                <Txt>{note.text}</Txt>
              </p>
            ))}
            {moved && <p className="setup__sub">Ces notes ne regardent que ta lane. Si l'une contredit le build, suis le build : il compte toute leur équipe.</p>}
          </Row>
        )}
      </dl>

      {(plan.tips.length > 0 || plan.silent.length > 0) && (
        <div className="plan__tips">
          <h3 className="essentials__setup">À savoir</h3>
          {plan.tips.map((tip, i) => (
            <Reason key={i} why={[tip]} />
          ))}
          {plan.silent.length > 0 && (
            <p className="muted small">
              {joinNames(plan.silent.map((s) => SITUATION_LABELS[s]))} : aucun OTP relevé ne change son build pour ça.
            </p>
          )}
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {page.keystone}, {plan.summoners.value.map(summonerName).join(' et ')}, {plan.items.map((i) => i.name).join(', ')}
      </p>
    </section>
  )
}

/** Ce que jouent les OTP : les chiffres, puis quelques joueurs, avec leur source. */
export function OtpBlock({ otp }: { otp: Otp }) {
  return (
    <section aria-labelledby={`otp-${otp.id}`}>
      <SectionTitle id={`otp-${otp.id}`}>Ce que jouent les OTP</SectionTitle>
      <Bullets items={otp.facts} />
      <ul className="otps">
        {otp.players.map((p) => {
          const source = findSource(p.source)
          return (
            <li key={p.name}>
              <p className="otps__name">
                <strong>{p.name}</strong>
                <span className="muted small"> {p.rank}</span>
              </p>
              <p className="muted">
                <Txt>{p.plays}</Txt>
              </p>
              {source && (
                <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-link small">
                  Voir la source
                  <Icon name="external" size={0.875} />
                </a>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
