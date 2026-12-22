/** Quiz : paquets de cartes, sessions d'une dizaine de cartes, boîtes de Leitner. */
import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { MINE, championName, useBundles, useLearn } from '../app/content.ts'
import { useNow } from '../app/hooks.ts'
import { buzz, HAPTIC, reducedMotion, useCountUp } from '../app/motion.ts'
import { Link } from '../components/Link.tsx'
import { navigate } from '../app/router.ts'
import { act, useAppState } from '../app/stores.ts'
import { ChampionIcon, Versus } from '../components/ChampionIcon.tsx'
import { Icon } from '../components/Icon.tsx'
import type { IconName } from '../components/Icon.tsx'
import { SpellScope, Txt } from '../components/SpellText.tsx'
import { Page } from '../components/Shell.tsx'
import { Button, EmptyState, List, LoadError, SectionTitle, Skeleton } from '../components/ui.tsx'
import { cardsFromBundle, cardsFromLessons, deckCards, deckStats, grade, pickSession, SESSION_SIZE } from '../lib/quiz.ts'
import type { Card, DeckContext, DeckStats } from '../lib/quiz.ts'
import { favoriteKeys, liveGames, parseMatchupKey, recordsByMatchup, setCard } from '../lib/state.ts'
import type { StoredState } from '../lib/state.ts'

const MY_IDS = MINE.map((c) => c.id)

/** Toutes les cartes de l'app (lots des six champions + leçons). */
function useAllCards(): { cards: Card[] | undefined; error: boolean } {
  const bundles = useBundles(MY_IDS)
  const learn = useLearn()
  const cards = useMemo(() => {
    if (!bundles.data || !learn.data) return undefined
    return [...bundles.data.flatMap((b) => cardsFromBundle(b, championName)), ...cardsFromLessons(learn.data.lessons)]
  }, [bundles.data, learn.data])
  return { cards, error: bundles.error || learn.error }
}

function deckContext(state: StoredState): DeckContext {
  const weak = new Set<string>()
  for (const [key, record] of recordsByMatchup(liveGames(state))) if (record.losses > record.wins) weak.add(key)
  return { favorites: new Set(favoriteKeys(state)), weak }
}

function deckTitle(deck: string): string {
  const [kind, ...rest] = deck.split(':')
  const arg = rest.join(':')
  if (kind === 'champion') return championName(arg)
  if (kind === 'favorites') return 'Mes favoris'
  if (kind === 'weak') return 'Mes matchups difficiles'
  if (kind === 'fundamentals') return 'Fondamentaux'
  if (kind === 'lesson') return 'Leçon'
  if (kind === 'matchup') {
    const m = parseMatchupKey(arg)
    return m ? `${championName(m.me)} contre ${championName(m.enemy)}` : 'Matchup'
  }
  return 'Toutes les cartes'
}

// ───────────────────────────── accueil du quiz ─────────────────────────────

export function QuizPage() {
  const state = useAppState()
  const { cards, error } = useAllCards()
  const now = useNow(60_000)

  if (error)
    return (
      <Page title="Quiz" home>
        <LoadError />
      </Page>
    )
  if (!cards)
    return (
      <Page title="Quiz" home>
        <Skeleton kind="list" />
      </Page>
    )

  const context = deckContext(state)
  const stats = (deck: string) => deckStats(deckCards(deck, cards, context), state.cards, now)
  const all = stats('all')
  const champions = MINE.map((c) => ({ id: c.id, stats: stats(`champion:${c.id}`) })).filter((c) => c.stats.total > 0)
  const special: { deck: string; icon: IconName; empty: string }[] = [
    { deck: 'favorites', icon: 'star', empty: 'Ajoute des fiches en favori pour les réviser ici.' },
    { deck: 'weak', icon: 'alert', empty: 'Les matchups où tu perds plus que tu ne gagnes apparaîtront ici.' },
    { deck: 'fundamentals', icon: 'learn', empty: 'Les cartes des leçons arrivent.' },
  ]

  return (
    <Page title="Quiz" home>
      {all.total === 0 ? (
        <EmptyState title="Bientôt" icon="quiz">
          Les cartes de révision arrivent avec les fiches de matchup.
        </EmptyState>
      ) : (
        <>
          <div className="quizhero">
            <div className="figures">
              <div>
                <strong className="num">{all.due}</strong>
                <span>à revoir</span>
              </div>
              <div>
                <strong className="num">{all.fresh}</strong>
                <span>nouvelles</span>
              </div>
              <div>
                <strong className="num">{all.mastered}</strong>
                <span>maîtrisées</span>
              </div>
              <div>
                <strong className="num">{all.total}</strong>
                <span>cartes</span>
              </div>
            </div>
            {all.total > all.fresh ? <Boxes stats={all} /> : <p className="muted small">Lance une première session : les cartes que tu connais reviendront de moins en moins souvent.</p>}
            <Link to={{ name: 'quizSession', deck: 'all' }} className="btn btn--primary btn--block">
              <Icon name="bolt" size={1.125} />
              Session rapide · {Math.min(SESSION_SIZE, all.total)} cartes
            </Link>
          </div>

          {champions.length > 0 && (
            <>
              <SectionTitle>Par champion</SectionTitle>
              <List>
                {champions.map((c) => (
                  <DeckRow key={c.id} deck={`champion:${c.id}`} stats={c.stats} icon={<ChampionIcon id={c.id} size={2.5} />} />
                ))}
              </List>
            </>
          )}

          <SectionTitle>Paquets</SectionTitle>
          <List>
            {special.map((s) => {
              const st = stats(s.deck)
              const icon = (
                <span className="list__icon">
                  <Icon name={s.icon} />
                </span>
              )
              return st.total > 0 ? (
                <DeckRow key={s.deck} deck={s.deck} stats={st} icon={icon} />
              ) : (
                <div key={s.deck} className="list__row is-disabled">
                  {icon}
                  <span className="grow">
                    <span className="list__title">{deckTitle(s.deck)}</span>
                    <br />
                    <span className="list__sub">{s.empty}</span>
                  </span>
                </div>
              )
            })}
          </List>
        </>
      )}
    </Page>
  )
}

function DeckRow({ deck, stats, icon }: { deck: string; stats: DeckStats; icon: ReactNode }) {
  const percent = stats.total === 0 ? 0 : Math.round((stats.mastered / stats.total) * 100)
  return (
    <Link to={{ name: 'quizSession', deck }} className="list__row">
      {icon}
      <span className="grow">
        <span className="list__title">{deckTitle(deck)}</span>
        <br />
        <span className="list__sub num">
          {stats.total} carte{stats.total > 1 ? 's' : ''}
          {stats.due > 0 && <span className="c-accent"> · {stats.due} à revoir</span>}
          {' · '}
          {percent} % maîtrisées
        </span>
        <span className="meter meter--deck" aria-hidden="true">
          <i style={{ '--p': percent / 100 } as CSSProperties} />
        </span>
      </span>
      <Icon name="chevronRight" size={1.125} />
    </Link>
  )
}

/** Répartition des cartes vues dans les cinq boîtes. */
function Boxes({ stats }: { stats: DeckStats }) {
  const max = Math.max(1, ...stats.boxes)
  return (
    <div className="boxes" role="img" aria-label={`Cartes par niveau : ${stats.boxes.map((n, i) => `niveau ${i + 1} : ${n}`).join(', ')}`}>
      {stats.boxes.map((count, i) => (
        <div className="boxes__col" key={i}>
          <span className="boxes__bar">
            <i style={{ height: `${Math.max(count > 0 ? 8 : 0, (count / max) * 100)}%`, '--i': i } as CSSProperties} />
          </span>
          <span className="boxes__n num">{count}</span>
          <span className="boxes__label">Niv. {i + 1}</span>
        </div>
      ))}
    </div>
  )
}

// ───────────────────────────── session ─────────────────────────────────────

export function QuizSessionPage({ deck }: { deck: string }) {
  const { cards, error } = useAllCards()
  const [round, setRound] = useState(0)
  const title = deckTitle(deck)

  return (
    <Page title={title} back={{ name: 'quiz' }}>
      {error ? <LoadError /> : !cards ? <Skeleton kind="article" /> : <QuizSession key={`${deck}:${round}`} deck={deck} cards={cards} onAgain={() => setRound(round + 1)} />}
    </Page>
  )
}

/** Durée de la première moitié du retournement (la carte se met de profil), en ms. Voir `.flash__card.is-turning`. */
const TURN_MS = 130
/** Durée de la sortie d'une carte notée, en ms. Voir `.flash__ghost`. */
const LEAVE_MS = 260
/** Éclats autour de l'anneau pour un sans-faute : angle en tours. */
const CONFETTI = [0.03, 0.11, 0.2, 0.28, 0.36, 0.45, 0.53, 0.61, 0.7, 0.78, 0.86, 0.95]

/** Les sorts cités par une carte sont ceux de son matchup, de son champion, ou d'une leçon. */
function CardScope({ card, children }: { card: Card; children: ReactNode }) {
  const matchup = card.matchup ? parseMatchupKey(card.matchup) : null
  if (matchup)
    return (
      <SpellScope me={matchup.me} enemies={[matchup.enemy]}>
        {children}
      </SpellScope>
    )
  if (card.champion) return <SpellScope me={card.champion}>{children}</SpellScope>
  return <SpellScope learn>{children}</SpellScope>
}

/** D'où vient la carte, avec les portraits quand elle parle d'un champion ou d'un matchup. */
function CardContext({ card }: { card: Card }) {
  const matchup = card.matchup ? parseMatchupKey(card.matchup) : null
  return (
    <p className="flash__context">
      {matchup ? (
        <Versus me={matchup.me} enemies={[matchup.enemy]} size={1.5} />
      ) : card.champion ? (
        <ChampionIcon id={card.champion} size={1.5} />
      ) : (
        <Icon name="learn" size={1} />
      )}
      <span>{card.context}</span>
    </p>
  )
}

interface QuizSessionProps {
  deck: string
  cards: Card[]
  onAgain: () => void
  /** Nombre de cartes de la session (10 par défaut). */
  size?: number
  /** Session ouverte par-dessus une page (révision express) : la fin propose de la refermer. */
  onClose?: () => void
}

export function QuizSession({ deck, cards, onAgain, size = SESSION_SIZE, onClose }: QuizSessionProps) {
  const state = useAppState()
  // La session est tirée une seule fois, au montage : répondre ne doit pas rebattre les cartes.
  const [session] = useState(() => pickSession(deckCards(deck, cards, deckContext(state)), state.cards, Date.now(), size))
  const [index, setIndex] = useState(0)
  // Retournement en deux temps : la carte se met de profil (« turning »), puis revient avec la réponse.
  const [face, setFace] = useState<'front' | 'turning' | 'back'>('front')
  const [known, setKnown] = useState(0)
  const [streak, setStreak] = useState({ now: 0, best: 0 })
  // La carte qu'on vient de noter s'en va par le côté pendant que la suivante est déjà là.
  const [gone, setGone] = useState<{ card: Card; ok: boolean } | null>(null)

  const card = session[index]
  const revealed = face === 'back'

  const reveal = () => {
    if (face !== 'front') return
    if (reducedMotion()) {
      setFace('back')
      return
    }
    setFace('turning')
    setTimeout(() => setFace((f) => (f === 'turning' ? 'back' : f)), TURN_MS)
  }
  const answer = (ok: boolean) => {
    if (!card || !revealed) return
    act((s, now) => setCard(s, card.id, grade(s.cards[card.id], ok, now)))
    const last = index + 1 >= session.length
    const total = known + (ok ? 1 : 0)
    if (ok) setKnown(total)
    const run = ok ? streak.now + 1 : 0
    setStreak({ now: run, best: Math.max(streak.best, run) })
    // La dernière carte fait vibrer selon le score ; les autres, un simple retour sous le doigt.
    buzz(last && total === session.length ? HAPTIC.win : HAPTIC.tap)
    setGone({ card, ok })
    setTimeout(() => setGone((g) => (g?.card === card ? null : g)), LEAVE_MS)
    setFace('front')
    setIndex(index + 1)
  }

  // Clavier : espace pour révéler, flèches ou 1 / 2 pour répondre.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!card || e.metaKey || e.ctrlKey || e.altKey) return
      if (face === 'front' && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        reveal()
      } else if (revealed && (e.key === 'ArrowLeft' || e.key === '1')) answer(false)
      else if (revealed && (e.key === 'ArrowRight' || e.key === '2')) answer(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (session.length === 0)
    return (
      <EmptyState title="Aucune carte dans ce paquet" icon="quiz">
        <Link to={{ name: 'quiz' }} className="text-link">
          Choisir un autre paquet
        </Link>
      </EmptyState>
    )
  if (!card) return <QuizDone known={known} total={session.length} best={streak.best} onAgain={onAgain} onClose={onClose} />

  const left = session.length - index - 1
  return (
    <div className="flash">
      <div className="wizard__progress">
        <span className="flash__status">
          <span className="num">
            Carte {index + 1} / {session.length}
          </span>
          {/* La série en cours : elle apparaît à deux bonnes réponses d'affilée et saute à chaque nouvelle. */}
          {streak.now >= 2 && (
            <span className="flash__streak num" key={streak.now}>
              <Icon name="bolt" size={0.875} />
              {streak.now} de suite
            </span>
          )}
        </span>
        <span className="meter" aria-hidden="true">
          <i style={{ '--p': index / session.length } as CSSProperties} />
        </span>
      </div>
      <div className="flash__stage">
        <CardScope card={card}>
          <div className={`flash__card is-${face}`} key={card.id} data-left={Math.min(2, left)}>
            <CardContext card={card} />
            <h2 className="flash__q">
              <Txt>{card.q}</Txt>
            </h2>
            {revealed ? (
              <p className="flash__a" aria-live="polite">
                <Txt>{card.a}</Txt>
              </p>
            ) : (
              <button type="button" className="flash__reveal" onClick={reveal}>
                <Icon name="eye" size={1.125} />
                Voir la réponse
              </button>
            )}
          </div>
        </CardScope>
        {gone && (
          <CardScope card={gone.card}>
            <div className={`flash__card flash__ghost ${gone.ok ? 'is-ok' : 'is-ko'}`} key={`gone-${gone.card.id}`} aria-hidden="true">
              <CardContext card={gone.card} />
              <p className="flash__q">
                <Txt>{gone.card.q}</Txt>
              </p>
              <p className="flash__a">
                <Txt>{gone.card.a}</Txt>
              </p>
            </div>
          </CardScope>
        )}
      </div>
      {revealed && (
        <div className="flash__grade">
          <button type="button" className="result__btn result__btn--loss" onClick={() => answer(false)}>
            À revoir
          </button>
          <button type="button" className="result__btn result__btn--win" onClick={() => answer(true)}>
            Je savais
          </button>
        </div>
      )}
    </div>
  )
}

const RING_R = 52
const RING_LENGTH = 2 * Math.PI * RING_R

/** Fin de session : l'anneau du score se trace, le chiffre monte, un sans-faute est fêté. */
function QuizDone({ known, total, best, onAgain, onClose }: { known: number; total: number; best: number; onAgain: () => void; onClose?: (() => void) | undefined }) {
  const shown = Math.round(useCountUp(known, { from: 0, duration: 700 }))
  const ratio = total === 0 ? 0 : known / total
  const perfect = known === total
  return (
    <div className="quizdone">
      <div className={`quizdone__ring${perfect ? ' is-perfect' : ''}`}>
        <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
          <circle className="quizdone__track" cx="60" cy="60" r={RING_R} />
          <circle
            className="quizdone__arc"
            cx="60"
            cy="60"
            r={RING_R}
            strokeDasharray={RING_LENGTH}
            style={{ '--from': RING_LENGTH, '--to': RING_LENGTH * (1 - ratio) } as CSSProperties}
          />
        </svg>
        <p className="quizdone__score num" aria-label={`${known} bonnes réponses sur ${total}`}>
          <strong>{shown}</strong>
          <span>sur {total}</span>
        </p>
        {perfect && (
          <span className="quizdone__confetti" aria-hidden="true">
            {CONFETTI.map((turn, i) => (
              <i key={i} style={{ '--a': `${turn}turn` } as CSSProperties} />
            ))}
          </span>
        )}
      </div>
      <p className="lead quizdone__verdict">{perfect ? 'Sans faute.' : known >= total / 2 ? 'Bien joué.' : 'Ça va rentrer.'}</p>
      {best >= 3 && !perfect && <p className="quizdone__best num">Meilleure série : {best} de suite</p>}
      <p className="muted">Les cartes à revoir reviendront plus vite, les autres dans quelques jours.</p>
      {onClose ? (
        <div className="stack quizdone__actions">
          <Button variant="primary" block onClick={onClose}>
            Terminé
          </Button>
          <Button variant="ghost" block onClick={onAgain}>
            Encore {total} carte{total > 1 ? 's' : ''}
          </Button>
        </div>
      ) : (
        <div className="stack quizdone__actions">
          <Button variant="primary" block onClick={onAgain}>
            Encore une session
          </Button>
          <Button variant="ghost" block onClick={() => navigate({ name: 'quiz' })}>
            Retour aux paquets
          </Button>
        </div>
      )}
    </div>
  )
}
