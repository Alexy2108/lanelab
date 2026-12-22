/** Mes champions et leurs guides. */
import { lazy, Suspense, useState } from 'react'
import type { ReactNode } from 'react'
import { INDEX, MINE, championName, findSource, hasGuide, isMine, useBundle } from '../app/content.ts'
import { Link } from '../components/Link.tsx'
import { navigate } from '../app/router.ts'
import { setPrefs } from '../app/stores.ts'
import { ChampionIcon, ItemLabel, SpellKey, SummonerLabel } from '../components/ChampionIcon.tsx'
import { Icon } from '../components/Icon.tsx'
import { SpellScope, Txt } from '../components/SpellText.tsx'
import { PatchLabel } from '../components/Patch.tsx'
import { Page } from '../components/Shell.tsx'
import { Bullets, Button, ComboKeys, DraftBadge, EmptyState, List, LoadError, SectionTitle, Skeleton } from '../components/ui.tsx'
import type { SlimKit } from '../data/app-types.ts'
import type { Guide, MyRole, Otp } from '../data/schema.ts'
import { OtpBlock } from './Build.tsx'
import { NotFoundPage } from './NotFound.tsx'
import { RunePageView } from './sheet/RunePage.tsx'

const ROLE_NAME: Record<MyRole, string> = { mid: 'Mid', adc: 'ADC' }

export function ChampionsPage() {
  return (
    <Page title="Champions" home>
      {(['mid', 'adc'] as const).map((role) => (
        <section key={role} aria-label={ROLE_NAME[role]}>
          <SectionTitle>{ROLE_NAME[role]}</SectionTitle>
          <List>
            {MINE.filter((c) => c.role === role).map((c) => {
              const guide = INDEX.guides.find((g) => g.id === c.id)
              const sheets = INDEX.sheets.filter((s) => s.me === c.id).length
              return (
                <Link key={c.id} to={{ name: 'champion', id: c.id }} className="list__row">
                  <ChampionIcon id={c.id} size={3} hero />
                  <span className="grow">
                    <span className="list__title">
                      {championName(c.id)} {guide?.draft && <DraftBadge />}
                    </span>
                    <br />
                    <span className="list__sub">{guide ? guide.tagline : 'Guide bientôt disponible'}</span>
                    <br />
                    <span className="list__sub num">
                      {sheets > 0 ? `${sheets} fiche${sheets > 1 ? 's' : ''} de matchup` : 'Fiches bientôt disponibles'}
                    </span>
                  </span>
                  <Icon name="chevronRight" size={1.125} />
                </Link>
              )
            })}
          </List>
        </section>
      ))}
    </Page>
  )
}

export function ChampionGuidePage({ id }: { id: string }) {
  const { data: bundle, error } = useBundle(id)
  if (!isMine(id)) return <NotFoundPage />
  const name = championName(id)
  const showMatchups = () => {
    setPrefs({ me: id })
    navigate({ name: 'home' })
  }
  return (
    <Page title={name} back={{ name: 'champions' }}>
      {error ? (
        <LoadError />
      ) : !bundle ? (
        <Skeleton kind="article" />
      ) : (
        <article className="guide">
          <header className="guide__hero">
            <ChampionIcon id={id} size={4} hero="main" />
            <div className="grow">
              <p className="guide__meta">
                {ROLE_NAME[bundle.role]}
                {bundle.guide && <PatchLabel patch={bundle.guide.patch} lead=" · " />} {bundle.guide?.draft && <DraftBadge />}
              </p>
              <p className="guide__tagline">{bundle.guide?.tagline ?? `Le guide de ${name} arrive bientôt.`}</p>
            </div>
          </header>
          <div className="guide__actions">
            <Button variant="primary" icon="matchups" onClick={showMatchups}>
              Ses matchups
            </Button>
            <Link to={{ name: 'quizSession', deck: `champion:${id}` }} className="btn btn--soft">
              <Icon name="quiz" size={1.125} />
              Quiz {name}
            </Link>
            {bundle.guide && (
              <Link to={{ name: 'build', me: id }} className="btn btn--soft">
                <Icon name="target" size={1.125} />
                Build selon la game
              </Link>
            )}
          </div>
          {bundle.guide ? (
            <SpellScope me={id}>
              <GuideBody guide={bundle.guide} otp={bundle.otp} kit={bundle.kits[id]} />
            </SpellScope>
          ) : (
            <EmptyState title="Bientôt" icon="learn">
              {hasGuide(id) ? 'Guide indisponible.' : `Runes, builds, combos et plan de jeu de ${name} arrivent.`}
            </EmptyState>
          )}
        </article>
      )}
    </Page>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="guide__block">
      <SectionTitle>{title}</SectionTitle>
      {children}
    </section>
  )
}

/** Le lecteur de combo plein écran : chargé au premier combo ouvert. */
const ComboPlayer = lazy(() => import('./guide/ComboPlayer.tsx'))

function GuideBody({ guide, otp, kit }: { guide: Guide; otp: Otp | null; kit: SlimKit | undefined }) {
  const sources = guide.sources.map((id) => ({ id, source: findSource(id) }))
  const [playing, setPlaying] = useState<number | null>(null)
  const combo = playing !== null ? guide.combos[playing] : undefined
  return (
    <>
      <Block title="Identité">
        <Bullets items={guide.identity} />
      </Block>
      <Block title="Comment tu gagnes">
        <Bullets items={guide.winConditions} tone="good" />
      </Block>
      <div className="guide__cols">
        <Block title="Forces">
          <Bullets items={guide.strengths} tone="good" />
        </Block>
        <Block title="Faiblesses">
          <Bullets items={guide.weaknesses} tone="bad" />
        </Block>
      </div>

      <Block title="Pics de puissance">
        <ol className="spikes">
          {guide.powerSpikes.map((spike, i) => (
            <li key={i}>
              <span className="spikes__when">{spike.when}</span>
              <span>
                <Txt>{spike.what}</Txt>
              </span>
            </li>
          ))}
        </ol>
      </Block>

      <Block title="Ordre des sorts">
        <div className="card stack">
          <div className="skill">
            <span className="skill__label">Niveaux 1 à 3</span>
            <span className="combo">
              {guide.skillOrder.first.map((key, i) => (
                <span className="combo__step" key={i}>
                  {i > 0 && <Icon name="chevronRight" size={0.875} className="combo__sep" />}
                  <SpellKey kit={kit} spellKey={key} />
                </span>
              ))}
            </span>
          </div>
          <div className="skill">
            <span className="skill__label">Priorité de max</span>
            <span className="combo">
              <span className="combo__step">
                <SpellKey kit={kit} spellKey="R" />
              </span>
              {guide.skillOrder.max.map((key, i) => (
                <span className="combo__step" key={i}>
                  <Icon name="chevronRight" size={0.875} className="combo__sep" />
                  <SpellKey kit={kit} spellKey={key} />
                </span>
              ))}
            </span>
          </div>
          {kit && (
            <ul className="skill__names">
              {kit.spells.map((s) => (
                <li key={s.key}>
                  <SpellKey kit={kit} spellKey={s.key} /> {s.name}
                </li>
              ))}
            </ul>
          )}
          <p className="muted">
            <Txt>{guide.skillOrder.note}</Txt>
          </p>
        </div>
      </Block>

      <Block title="Combos">
        <div className="stack">
          {guide.combos.map((combo, i) => (
            <div className="card combocard" key={i}>
              <div className="combocard__head">
                <p className="card__title">{combo.name}</p>
                <button type="button" className="combocard__play" onClick={() => setPlaying(i)} aria-haspopup="dialog">
                  <Icon name="play" size={1} />
                  <span>
                    Voir<span className="sr-only"> le combo {combo.name} pas à pas</span>
                  </span>
                </button>
              </div>
              <p className="combo-line" aria-label={combo.keys.replace(/→/g, 'puis')}>
                <ComboKeys keys={combo.keys} renderKey={(key) => <SpellKey kit={kit} spellKey={key} />} />
              </p>
              <p>
                <Txt>{combo.when}</Txt>
              </p>
              {combo.note && (
                <p className="muted small card__note">
                  <Txt>{combo.note}</Txt>
                </p>
              )}
            </div>
          ))}
        </div>
        {combo && (
          <Suspense fallback={null}>
            <ComboPlayer combo={combo} kit={kit} champion={guide.id} onClose={() => setPlaying(null)} />
          </Suspense>
        )}
      </Block>

      <Block title="Runes">
        <div className="stack">
          {guide.runePages.map((page) => (
            <div className="card" key={page.id}>
              <p className="card__title">{page.name}</p>
              <RunePageView page={page} />
            </div>
          ))}
        </div>
      </Block>

      <Block title="Départs">
        <div className="stack">
          {guide.starts.map((start) => (
            <div className="card" key={start.id}>
              <p className="card__title">{start.name}</p>
              <p className="itemrow">
                {start.items.map((item, i) => (
                  <ItemLabel key={i} name={item} />
                ))}
              </p>
              <p className="muted">
                <Txt>{start.when}</Txt>
              </p>
            </div>
          ))}
        </div>
      </Block>

      <Block title="Builds">
        <div className="stack">
          {guide.builds.map((build) => (
            <div className="card" key={build.id}>
              <p className="card__title">{build.name}</p>
              <p className="muted">
                <Txt>{build.when}</Txt>
              </p>
              <dl className="build">
                <div>
                  <dt>Bottes</dt>
                  <dd>
                    <ItemLabel name={build.boots} />
                  </dd>
                </div>
                <div>
                  <dt>Core</dt>
                  <dd>
                    <ol className="build__path">
                      {build.core.map((item, i) => (
                        <li key={i}>
                          <span className="setup__step num" aria-hidden="true">
                            {i + 1}
                          </span>
                          <ItemLabel name={item} />
                        </li>
                      ))}
                    </ol>
                  </dd>
                </div>
                {build.next.length > 0 && (
                  <div>
                    <dt>Ensuite</dt>
                    <dd className="itemrow">
                      {build.next.map((item, i) => (
                        <ItemLabel key={i} name={item} />
                      ))}
                    </dd>
                  </div>
                )}
                {build.situational.length > 0 && (
                  <div>
                    <dt>Selon la game</dt>
                    <dd>
                      <ul className="build__sit">
                        {build.situational.map((s, i) => (
                          <li key={i}>
                            <ItemLabel name={s.item} />
                            <span className="muted small">
                              <Txt>{s.when}</Txt>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          ))}
        </div>
      </Block>

      <Block title="Sorts d'invocateur">
        <div className="card">
          <p className="itemrow">
            <SummonerLabel id={guide.summoners.default[0]} />
            <SummonerLabel id={guide.summoners.default[1]} />
          </p>
          <p className="muted">
            <Txt>{guide.summoners.note}</Txt>
          </p>
        </div>
      </Block>

      {otp && (
        <div className="guide__block">
          <OtpBlock otp={otp} />
        </div>
      )}

      <Block title="Plan de jeu">
        <div className="phases">
          <div className="phase">
            <p className="phase__label">Début de partie</p>
            <Bullets items={guide.gameplan.early} />
          </div>
          <div className="phase">
            <p className="phase__label">Milieu de partie</p>
            <Bullets items={guide.gameplan.mid} />
          </div>
          <div className="phase">
            <p className="phase__label">Fin de partie</p>
            <Bullets items={guide.gameplan.late} />
          </div>
        </div>
      </Block>

      <Block title="En teamfight">
        <Bullets items={guide.teamfight} />
      </Block>
      <Block title="Erreurs à éviter">
        <Bullets items={guide.mistakes} tone="bad" />
      </Block>

      <Block title="En draft">
        <div className="guide__cols">
          <div>
            <p className="guide__sub c-go">Prends-le quand</p>
            <Bullets items={guide.draft_advice.pickWhen} tone="good" />
          </div>
          <div>
            <p className="guide__sub c-danger">Évite-le quand</p>
            <Bullets items={guide.draft_advice.avoidWhen} tone="bad" />
          </div>
        </div>
        <p className="guide__sub">Bans conseillés</p>
        <ul className="bans">
          {guide.draft_advice.bans.map((ban) => (
            <li key={ban.champion}>
              <ChampionIcon id={ban.champion} size={2.25} />
              <span>
                <strong>{championName(ban.champion)}</strong>
                <br />
                <span className="muted">
                  <Txt>{ban.why}</Txt>
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Block>

      {sources.length > 0 && (
        <Block title="Sources">
          <ul className="sources">
            {sources.map(({ id, source }) => (
              <li key={id}>
                {source ? (
                  <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-link">
                    {source.title}
                    <Icon name="external" size={0.875} />
                  </a>
                ) : (
                  <span className="muted">{id}</span>
                )}
              </li>
            ))}
          </ul>
        </Block>
      )}
    </>
  )
}
