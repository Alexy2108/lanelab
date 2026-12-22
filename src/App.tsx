import { useLayoutEffect } from 'react'
import type { ReactNode } from 'react'
import { consumeScroll, useRoute } from './app/router.ts'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { Nav, Toasts } from './components/Shell.tsx'
import { laneOf } from './lib/lane.ts'
import { toPath } from './lib/routes.ts'
import type { Route } from './lib/routes.ts'
import { BuildPage } from './pages/Build.tsx'
import { ChampionGuidePage, ChampionsPage } from './pages/Champions.tsx'
import { DraftPage } from './pages/Draft.tsx'
import { GamePage } from './pages/Game.tsx'
import { HomePage } from './pages/Home.tsx'
import { LearnPage, LessonPage } from './pages/Learn.tsx'
import { NotFoundPage } from './pages/NotFound.tsx'
import { PostgamePage } from './pages/Postgame.tsx'
import { QuizPage, QuizSessionPage } from './pages/Quiz.tsx'
import { SettingsPage } from './pages/Settings.tsx'
import { SheetPage } from './pages/SheetPage.tsx'
import { StatsPage } from './pages/Stats.tsx'

function pageFor(route: Route): ReactNode {
  // La clé force un état neuf quand on passe d'une fiche (ou d'une leçon) à une autre.
  const key = toPath(route)
  switch (route.name) {
    case 'home': return <HomePage />
    case 'sheet': return <SheetPage key={key} me={route.me} lane={[{ role: 'mid', enemy: route.enemy }]} />
    case 'bot': return <SheetPage key={key} me={route.me} lane={laneOf(route)} />
    case 'game': return <GamePage key={key} me={route.me} lane={laneOf(route)} />
    case 'build': return <BuildPage key={route.me} me={route.me} vs={route.vs} lane={route.lane} sup={route.sup} />
    case 'champions': return <ChampionsPage />
    case 'champion': return <ChampionGuidePage key={key} id={route.id} />
    case 'learn': return <LearnPage />
    case 'lesson': return <LessonPage key={key} id={route.id} />
    case 'draft': return <DraftPage />
    case 'postgame': return <PostgamePage />
    case 'quiz': return <QuizPage />
    case 'quizSession': return <QuizSessionPage key={key} deck={route.deck} />
    case 'stats': return <StatsPage />
    case 'settings': return <SettingsPage />
    case 'notFound': return <NotFoundPage />
  }
}

export function App() {
  const route = useRoute()
  const bare = route.name === 'game'

  // Après une navigation : haut de page pour un lien, position retrouvée pour un retour.
  useLayoutEffect(() => {
    const y = consumeScroll()
    if (y === null) return
    window.scrollTo(0, y)
    if (y === 0) document.getElementById('main')?.focus({ preventScroll: true })
  }, [route])

  return (
    <div className={`app${bare ? ' app--bare' : ''}`}>
      <button type="button" className="skip-link" onClick={() => document.getElementById('main')?.focus()}>
        Aller au contenu
      </button>
      <ErrorBoundary key={toPath(route)}>{pageFor(route)}</ErrorBoundary>
      {!bare && <Nav route={route} />}
      <Toasts />
    </div>
  )
}
