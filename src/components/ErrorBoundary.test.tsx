import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary.tsx'

// Pas de DOM dans les tests (environnement node) : React ne passe par une limite d'erreur que dans un
// rendu client. On vérifie donc chaque pièce du contrat : l'état après une erreur, le journal, et ce
// que la limite affiche dans chacun de ses deux états.
const boundary = (failed: boolean) => {
  const b = new ErrorBoundary({ children: <p className="page">Contenu de la page</p> })
  b.state = { failed }
  return b
}

describe('ErrorBoundary', () => {
  afterEach(() => vi.restoreAllMocks())

  it('passe en échec à la première erreur de rendu', () => {
    expect(ErrorBoundary.getDerivedStateFromError()).toEqual({ failed: true })
    expect(new ErrorBoundary({ children: null }).state).toEqual({ failed: false })
  })

  it('affiche la page telle quelle tant que rien ne casse', () => {
    expect(renderToStaticMarkup(<>{boundary(false).render()}</>)).toBe('<p class="page">Contenu de la page</p>')
  })

  it('remplace la page par un message, sans toucher au reste de l’app', () => {
    const html = renderToStaticMarkup(<>{boundary(true).render()}</>)
    expect(html).not.toContain('Contenu de la page')
    expect(html).toContain('role="alert"')
    expect(html).toContain('Cette page ne s&#x27;affiche pas')
    // Une sortie : recharger, ou revenir aux matchups. Le contenu reste la cible du lien d'évitement.
    expect(html).toMatch(/<button[^>]*>Recharger<\/button>/)
    expect(html).toMatch(/<a[^>]*href="#\/"[^>]*>Matchups<\/a>/)
    expect(html).toContain('id="main"')
  })

  it("journalise l'erreur avec la pile des composants", () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const error = new Error('boum')
    boundary(false).componentDidCatch(error, { componentStack: '\n    at Fiche' })
    expect(log).toHaveBeenCalledWith('[lanelab] erreur d’affichage', error, '\n    at Fiche')
  })
})
