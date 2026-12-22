/** Apprendre : fondamentaux, aide à la draft, checklist d'après-game. */
import { useId, useState } from 'react'
import { INDEX, MINE, findSource, useLearn } from '../app/content.ts'
import { usePrefs } from '../app/stores.ts'
import { Link } from '../components/Link.tsx'
import { Icon } from '../components/Icon.tsx'
import type { IconName } from '../components/Icon.tsx'
import { SpellScope, Txt } from '../components/SpellText.tsx'
import { Page } from '../components/Shell.tsx'
import { Bullets, DraftBadge, EmptyState, List, LoadError, SectionTitle, Skeleton } from '../components/ui.tsx'
import type { LessonRef } from '../data/app-types.ts'
import type { Lesson, LessonBlock, QA } from '../data/schema.ts'
import type { Route } from '../lib/routes.ts'
import { NotFoundPage } from './NotFound.tsx'

const CATEGORIES: { id: Lesson['category']; label: string }[] = [
  { id: 'lane', label: 'Phase de lane' },
  { id: 'combat', label: 'Combats' },
  { id: 'macro', label: 'Macro' },
  { id: 'mental', label: 'Mental' },
]
const FOR_ROLE: Record<Lesson['forRole'], string | null> = { all: null, mid: 'Mid', adc: 'ADC' }

const tools = (me: string): { to: Route; icon: IconName; title: string; text: string }[] => [
  { to: { name: 'draft' }, icon: 'draft', title: 'Aide à la draft', text: 'Quel champion prendre face aux picks adverses, et quoi bannir.' },
  { to: { name: 'build', me }, icon: 'target', title: 'Build selon la game', text: "Runes, sorts d'invocateur et objets des OTP selon l'équipe adverse." },
  { to: { name: 'postgame' }, icon: 'flag', title: "Checklist d'après-game", text: 'Quelques questions pour comprendre une défaite et savoir quoi travailler.' },
]

export function LearnPage() {
  const { me } = usePrefs()
  return (
    <Page title="Apprendre" home>
      <SectionTitle>Outils</SectionTitle>
      <List>
        {tools(me ?? MINE[0]!.id).map((tool) => (
          <Link key={tool.title} to={tool.to} className="list__row">
            <span className="list__icon">
              <Icon name={tool.icon} />
            </span>
            <span className="grow">
              <span className="list__title">{tool.title}</span>
              <br />
              <span className="list__sub">{tool.text}</span>
            </span>
            <Icon name="chevronRight" size={1.125} />
          </Link>
        ))}
      </List>

      <SectionTitle aside={INDEX.lessons.length > 0 ? <small className="num">{INDEX.lessons.length}</small> : undefined}>Fondamentaux</SectionTitle>
      {INDEX.lessons.length === 0 ? (
        <EmptyState title="Bientôt" icon="learn">
          Les leçons sur la gestion de vague, les trades, le tempo et le mental arrivent.
        </EmptyState>
      ) : (
        CATEGORIES.map((category) => {
          const lessons = INDEX.lessons.filter((l) => l.category === category.id)
          if (lessons.length === 0) return null
          return (
            <section key={category.id} className="lessons" aria-label={category.label}>
              <h3 className="lessons__cat">{category.label}</h3>
              <List>
                {lessons.map((lesson) => (
                  <LessonRow key={lesson.id} lesson={lesson} />
                ))}
              </List>
            </section>
          )
        })
      )}
    </Page>
  )
}

function LessonRow({ lesson }: { lesson: LessonRef }) {
  return (
    <Link to={{ name: 'lesson', id: lesson.id }} className="list__row">
      <span className="grow">
        <span className="list__title">
          {lesson.title} {FOR_ROLE[lesson.forRole] && <span className="badge">{FOR_ROLE[lesson.forRole]}</span>} {lesson.draft && <DraftBadge />}
        </span>
        <br />
        <span className="list__sub">{lesson.summary}</span>
      </span>
      <Icon name="chevronRight" size={1.125} />
    </Link>
  )
}

export function LessonPage({ id }: { id: string }) {
  const { data: learn, error } = useLearn()
  const ref = INDEX.lessons.find((l) => l.id === id)
  if (!ref) return <NotFoundPage />
  const lesson = learn?.lessons.find((l) => l.id === id)
  return (
    <Page title={ref.title} back={{ name: 'learn' }}>
      {error ? (
        <LoadError />
      ) : !lesson ? (
        <Skeleton kind="article" label="Chargement de la leçon…" />
      ) : (
        <SpellScope learn>
          <article className="lesson">
            <p className="lesson__meta">
              {CATEGORIES.find((c) => c.id === lesson.category)?.label}
              {FOR_ROLE[lesson.forRole] && ` · ${FOR_ROLE[lesson.forRole]}`}
              <span className="num"> · Patch {lesson.patch}</span> {lesson.draft && <DraftBadge />}
            </p>
            <p className="lead">
              <Txt>{lesson.summary}</Txt>
            </p>
            <div className="tldr">
              <p className="tldr__label">À retenir</p>
              <Bullets items={lesson.tldr} />
            </div>
            {lesson.sections.map((section, i) => (
              <section key={i} className="lesson__section">
                <h2>{section.title}</h2>
                {section.body.map((block, k) => (
                  <Block key={k} block={block} />
                ))}
              </section>
            ))}
            {lesson.quiz.length > 0 && (
              <section className="lesson__section">
                <h2>Teste-toi</h2>
                <ul className="qa">
                  {lesson.quiz.map((qa, i) => (
                    <Question key={i} qa={qa} />
                  ))}
                </ul>
                <p>
                  <Link to={{ name: 'quizSession', deck: `lesson:${lesson.id}` }} className="text-link">
                    Réviser cette leçon en quiz
                  </Link>
                </p>
              </section>
            )}
            {lesson.sources.length > 0 && (
              <section className="lesson__section">
                <h2>Sources</h2>
                <ul className="sources">
                  {lesson.sources.map((sid) => {
                    const source = findSource(sid)
                    return (
                      <li key={sid}>
                        {source ? (
                          <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-link">
                            {source.title}
                            <Icon name="external" size={0.875} />
                          </a>
                        ) : (
                          <span className="muted">{sid}</span>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
          </article>
        </SpellScope>
      )}
    </Page>
  )
}

function Block({ block }: { block: LessonBlock }) {
  if ('p' in block)
    return (
      <p className="prose">
        <Txt>{block.p}</Txt>
      </p>
    )
  if ('list' in block) return <Bullets items={block.list} />
  if ('tip' in block)
    return (
      <div className="note note--tip">
        <Icon name="check" size={1.125} />
        <p>
          <Txt>{block.tip}</Txt>
        </p>
      </div>
    )
  return (
    <div className="note note--warn">
      <Icon name="alert" size={1.125} />
      <p>
        <Txt>{block.warn}</Txt>
      </p>
    </div>
  )
}

/** Question dont la réponse se déplie au toucher. */
function Question({ qa }: { qa: QA }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <li className={`qa__item${open ? ' is-open' : ''}`}>
      <button type="button" className="qa__q" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span>
          <Txt>{qa.q}</Txt>
        </span>
        <Icon name="chevronDown" size={1.125} className={open ? 'is-flipped' : undefined} />
      </button>
      <div id={id} className="qa__body">
        <p className="qa__a">
          <Txt>{qa.a}</Txt>
        </p>
      </div>
    </li>
  )
}
