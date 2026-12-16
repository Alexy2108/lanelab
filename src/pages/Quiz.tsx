/** Quiz : paquets de cartes, sessions d'une dizaine de cartes, boîtes de Leitner. */
import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { MINE, championName, useBundles, useLearn } from '../app/content.ts'
import { useNow } from '../app/hooks.ts'
import { Link } from '../components/Link.tsx'
import { navigate } from '../app/router.ts'
import { act, useAppState } from '../app/stores.ts'
import { ChampionIcon } from '../components/ChampionIcon.tsx'
import { Icon } from '../components/Icon.tsx'
import type { IconName } from '../components/Icon.tsx'
import { Page } from '../components/Shell.tsx'
import { Button, EmptyState, LoadError, Loading, SectionTitle } from '../components/ui.tsx'
import { cardsFromBundle, cardsFromLessons, deckCards, deckStats, grade, pickSession, SESSION_SIZE } from '../lib/quiz.ts'
import type { Card, DeckContext, DeckStats } from '../lib/quiz.ts'
import { favoriteKeys, liveGames, parseMatchupKey, recordsByMatchup, setCard } from '../lib/state.ts'
import type { StoredState } from '../lib/state.ts'
import { typo } from '../lib/format.ts'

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
        <Loading />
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
              <div className="list">
                {champions.map((c) => (
                  <DeckRow key={c.id} deck={`champion:${c.id}`} stats={c.stats} icon={<ChampionIcon id={c.id} size={2.5} />} />
                ))}
              </div>
            </>
          )}

          <SectionTitle>Paquets</SectionTitle>
          <div className="list">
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
          </div>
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
          <i style={{ width: `${percent}%` }} />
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
            <i style={{ height: `${Math.max(count > 0 ? 8 : 0, (count / max) * 100)}%` }} />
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
      {error ? <LoadError /> : !cards ? <Loading /> : <QuizSession key={`${deck}:${round}`} deck={deck} cards={cards} onAgain={() => setRound(round + 1)} />}
    </Page>
  )
}

function QuizSession({ deck, cards, onAgain }: { deck: string; cards: Card[]; onAgain: () => void }) {
  const state = useAppState()
  // La session est tirée une seule fois, au montage : répondre ne doit pas rebattre les cartes.
  const [session] = useState(() => pickSession(deckCards(deck, cards, deckContext(state)), state.cards, Date.now()))
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [known, setKnown] = useState(0)

  const card = session[index]
  const answer = (ok: boolean) => {
    if (!card) return
    act((s, now) => setCard(s, card.id, grade(s.cards[card.id], ok, now)))
    if (ok) setKnown(known + 1)
    setRevealed(false)
    setIndex(index + 1)
  }

  // Clavier : espace pour révéler, flèches ou 1 / 2 pour répondre.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!card || e.metaKey || e.ctrlKey || e.altKey) return
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        setRevealed(true)
      } else if (revealed && (e.key === 'ArrowLeft' || e.key === '1')) answer(false)
      else if (revealed && (e.key === 'ArrowRight' || e.key === '2')) answer(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <>
      {session.length === 0 ? (
        <EmptyState title="Aucune carte dans ce paquet" icon="quiz">
          <Link to={{ name: 'quiz' }} className="text-link">
            Choisir un autre paquet
          </Link>
        </EmptyState>
      ) : !card ? (
        <div className="quizdone">
          <p className="quizdone__score num">
            {known} / {session.length}
          </p>
          <p className="lead">{known === session.length ? 'Sans faute.' : known >= session.length / 2 ? 'Bien joué.' : 'Ça va rentrer.'}</p>
          <p className="muted">Les cartes à revoir reviendront plus vite, les autres dans quelques jours.</p>
          <div className="stack quizdone__actions">
            <Button variant="primary" block onClick={onAgain}>
              Encore une session
            </Button>
            <Button variant="ghost" block onClick={() => navigate({ name: 'quiz' })}>
              Retour aux paquets
            </Button>
          </div>
        </div>
      ) : (
        <div className="flash">
          <div className="wizard__progress">
            <span className="num">
              Carte {index + 1} / {session.length}
            </span>
            <span className="meter" aria-hidden="true">
              <i style={{ width: `${(index / session.length) * 100}%` }} />
            </span>
          </div>
          <div className="flash__card">
            <p className="flash__context">{card.context}</p>
            <h2 className="flash__q">{typo(card.q)}</h2>
            {revealed ? (
              <p className="flash__a" aria-live="polite">
                {typo(card.a)}
              </p>
            ) : (
              <button type="button" className="flash__reveal" onClick={() => setRevealed(true)}>
                <Icon name="eye" size={1.125} />
                Voir la réponse
              </button>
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
      )}
    </>
  )
}
