/** Checklist d'après-game : quelques questions, puis un diagnostic et des leçons conseillées. */
import { useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { INDEX, championName, useLearn } from '../app/content.ts'
import { Link } from '../components/Link.tsx'
import { act, useAppState } from '../app/stores.ts'
import { toast } from '../app/toast.ts'
import { buzz, HAPTIC, useStagger } from '../app/motion.ts'
import { Icon } from '../components/Icon.tsx'
import { Page } from '../components/Shell.tsx'
import { Button, DraftBadge, EmptyState, IconButton, List, LoadError, SectionTitle, Skeleton } from '../components/ui.tsx'
import type { Postgame } from '../data/schema.ts'
import { formatDay, typo } from '../lib/format.ts'
import { sheetRoute } from '../lib/lane.ts'
import { readReview } from '../lib/postgame.ts'
import { deleteReview, liveGames, liveReviews, restoreReview, saveReview } from '../lib/state.ts'
import type { GameRecord, Review } from '../lib/state.ts'

/** Une partie enregistrée depuis moins de 3 heures est « la game que tu viens de jouer ». */
const RECENT_GAME_MS = 3 * 60 * 60 * 1000

function gameLabel(game: GameRecord): string {
  const enemies = (['mid', 'adc', 'support'] as const).flatMap((role) => (game.enemies[role] ? [championName(game.enemies[role])] : []))
  return `${championName(game.me)}${enemies.length ? ` contre ${enemies.join(' et ')}` : ''}`
}

export function PostgamePage() {
  const { data: learn, error } = useLearn()
  const state = useAppState()
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [step, setStep] = useState(-1)
  // Sens du dernier pas : la question suivante arrive de la droite, la précédente de la gauche.
  const [dir, setDir] = useState<'next' | 'prev'>('next')
  const [saved, setSaved] = useState(false)
  const lastGame = useMemo(() => liveGames(state)[0], [state])
  const reviews = useMemo(() => liveReviews(state), [state])
  const postgame = learn?.postgame

  const restart = () => {
    setAnswers({})
    setStep(-1)
    setSaved(false)
  }

  return (
    <Page title="Checklist d'après-game" back={{ name: 'learn' }}>
      {error ? (
        <LoadError />
      ) : !learn ? (
        <Skeleton kind="lines" label="Chargement de la checklist…" />
      ) : !postgame ? (
        <EmptyState title="Bientôt" icon="flag">
          La checklist d'après-game arrive. En attendant, relis la fiche du matchup que tu viens de jouer.
        </EmptyState>
      ) : step < 0 ? (
        <div className="stack stack--l">
          <div className="stack">
            <p className="lead">{postgame.intro}</p>
            {postgame.draft && (
              <p>
                <DraftBadge />
              </p>
            )}
            {lastGame && (
              <p className="muted">
                Dernière game enregistrée : {gameLabel(lastGame)}, {lastGame.win ? 'victoire' : 'défaite'}, {formatDay(lastGame.ts)}.
              </p>
            )}
            <Button
              variant="primary"
              block
              onClick={() => {
                setDir('next')
                setStep(0)
              }}
            >
              Commencer · {postgame.questions.length} questions
            </Button>
          </div>
          {reviews.length > 0 && <History reviews={reviews} postgame={postgame} />}
        </div>
      ) : step < postgame.questions.length ? (
        <QuestionStep
          postgame={postgame}
          step={step}
          dir={dir}
          chosen={answers[postgame.questions[step]!.id]}
          onAnswer={(index) => {
            buzz(HAPTIC.tap)
            setAnswers({ ...answers, [postgame.questions[step]!.id]: index })
            setDir('next')
            setStep(step + 1)
          }}
          onBack={() => {
            setDir('prev')
            setStep(step - 1)
          }}
        />
      ) : (
        <Summary
          postgame={postgame}
          answers={answers}
          lastGame={lastGame}
          saved={saved}
          onSave={() => {
            const gameId = lastGame && Date.now() - lastGame.ts < RECENT_GAME_MS ? lastGame.id : undefined
            act((s, now) => saveReview(s, gameId ? { answers, gameId } : { answers }, now))
            setSaved(true)
            toast('Bilan enregistré')
          }}
          onRestart={restart}
        />
      )}
    </Page>
  )
}

interface QuestionStepProps {
  postgame: Postgame
  step: number
  dir: 'next' | 'prev'
  chosen: number | undefined
  onAnswer: (index: number) => void
  onBack: () => void
}

function QuestionStep({ postgame, step, dir, chosen, onAnswer, onBack }: QuestionStepProps) {
  const question = postgame.questions[step]!
  const total = postgame.questions.length
  return (
    <div className="wizard">
      <div className="wizard__progress">
        <span className="num">
          Question {step + 1} / {total}
        </span>
        <span className="meter" aria-hidden="true">
          <i style={{ '--p': step / total } as CSSProperties} />
        </span>
      </div>
      {/* Une clé par question : de nouveaux boutons (pas de survol ni de focus hérités), qui arrivent du bon côté. */}
      <div key={step} className={`wizard__step wizard__step--${dir}`}>
        <h2 className="wizard__q">{typo(question.question)}</h2>
        {question.help && <p className="muted">{typo(question.help)}</p>}
        <div className="wizard__answers">
          {question.answers.map((answer, i) => (
            <button type="button" key={i} className={`answer${chosen === i ? ' is-chosen' : ''}`} onClick={() => onAnswer(i)}>
              {typo(answer.label)}
            </button>
          ))}
        </div>
      </div>
      <Button variant="ghost" icon="back" onClick={onBack}>
        {step === 0 ? 'Revenir au début' : 'Question précédente'}
      </Button>
    </div>
  )
}

interface SummaryProps {
  postgame: Postgame
  answers: Record<string, number>
  lastGame: GameRecord | undefined
  saved: boolean
  onSave: () => void
  onRestart: () => void
}

function Summary({ postgame, answers, lastGame, saved, onSave, onRestart }: SummaryProps) {
  const { points } = readReview(postgame, answers)
  const diagnosis = useRef<HTMLUListElement>(null)
  useStagger(diagnosis)
  const lessons = [...new Set(points.flatMap((p) => p.answer.lessons))]
    .map((id) => INDEX.lessons.find((l) => l.id === id))
    .filter((l) => l !== undefined)
  return (
    <div className="stack stack--l">
      <div>
        <h2 className="wizard__q">
          {points.length === 0 ? 'Rien à signaler' : points.length === 1 ? 'Un point à travailler' : `${points.length} points à travailler`}
        </h2>
        {points.length === 0 && <p className="muted">D'après tes réponses, tu as joué proprement. Certaines games ne se gagnent pas : passe à la suivante.</p>}
      </div>
      {points.length > 0 && (
        <ul className="diagnosis" ref={diagnosis}>
          {points.map((p, i) => (
            <li key={i} style={{ '--i': i * 3 } as CSSProperties}>
              <p className="diagnosis__q">{typo(p.question)}</p>
              <p className="diagnosis__a">{typo(p.answer.label)}</p>
              {p.answer.diagnosis && <p>{typo(p.answer.diagnosis)}</p>}
            </li>
          ))}
        </ul>
      )}
      {lessons.length > 0 && (
        <section aria-label="Leçons conseillées">
          <SectionTitle>Leçons conseillées</SectionTitle>
          <List>
            {lessons.map((lesson) => (
              <Link key={lesson.id} to={{ name: 'lesson', id: lesson.id }} className="list__row">
                <span className="grow">
                  <span className="list__title">{lesson.title}</span>
                  <br />
                  <span className="list__sub">{lesson.summary}</span>
                </span>
                <Icon name="chevronRight" size={1.125} />
              </Link>
            ))}
          </List>
        </section>
      )}
      {lastGame && (
        <Link to={sheetRoute(lastGame.me, lastGame.enemies)} className="btn btn--soft btn--block">
          Revoir la fiche : {gameLabel(lastGame)}
        </Link>
      )}
      <div className="row">
        <Button variant="primary" className="grow" onClick={onSave} disabled={saved} icon={saved ? 'check' : undefined}>
          {saved ? 'Bilan enregistré' : 'Enregistrer ce bilan'}
        </Button>
        <Button variant="ghost" onClick={onRestart}>
          Recommencer
        </Button>
      </div>
    </div>
  )
}

function History({ reviews, postgame }: { reviews: Review[]; postgame: Postgame }) {
  const state = useAppState()
  const remove = (review: Review) => {
    act((s, now) => deleteReview(s, review.id, now))
    toast('Bilan supprimé', { action: { label: 'Annuler', run: () => act((s, now) => restoreReview(s, review.id, now)) } })
  }
  return (
    <section aria-label="Bilans enregistrés">
      <SectionTitle aside={<small className="num">{reviews.length}</small>}>Mes bilans</SectionTitle>
      <List as="ul">
        {reviews.slice(0, 10).map((review) => {
          const { points, archived } = readReview(postgame, review.answers)
          const game = review.gameId ? state.games[review.gameId] : undefined
          const title = points.length > 0 ? `${points.length} point${points.length > 1 ? 's' : ''} à travailler` : archived ? 'Bilan archivé' : 'Rien à signaler'
          return (
            <li key={review.id} className="list__row">
              <span className="grow">
                <span className="list__title">
                  {title} {archived && points.length > 0 && <span className="badge">Archivé</span>}
                </span>
                <br />
                <span className="list__sub">
                  {formatDay(review.ts)}
                  {game && !game.deleted && ` · ${gameLabel(game)}`}
                </span>
                {points.length > 0 && (
                  <>
                    <br />
                    <span className="list__sub">{points.map((p) => typo(p.answer.label)).join(' · ')}</span>
                  </>
                )}
                {archived && (
                  <>
                    <br />
                    <span className="list__sub">Fait avec une ancienne version de la checklist.</span>
                  </>
                )}
              </span>
              <IconButton icon="trash" label="Supprimer ce bilan" onClick={() => remove(review)} />
            </li>
          )
        })}
      </List>
    </section>
  )
}
