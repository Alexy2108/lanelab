import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { preloadRoute } from './app/content.ts'
import { hasViewTransitions } from './app/motion.ts'
import { startPwa } from './app/pwa.ts'
import { applyPrefs, prefs } from './app/stores.ts'
import { parseRoute } from './lib/routes.ts'
import './styles/tokens.css'
import './styles/base.css'
import './styles/shell.css'
import './styles/components.css'
import './styles/home.css'
import './styles/sheet.css'
import './styles/game.css'
import './styles/pages.css'
import './styles/motion.css'

applyPrefs(prefs.get())
prefs.subscribe(() => applyPrefs(prefs.get()))

// Avec les transitions de vue, la page n'a pas besoin de son fondu d'entrée de secours.
if (hasViewTransitions()) document.documentElement.classList.add('vt')
// Sans écouteur tactile, Safari sur iOS n'applique pas `:active` : les touches ne répondraient pas au doigt.
document.addEventListener('touchstart', () => undefined, { passive: true })
// Dès que le doigt se pose sur un lien interne, sa page commence à charger : elle s'affichera d'un coup.
document.addEventListener(
  'pointerdown',
  (e) => {
    const target = (e.target as Element | null)?.closest?.('a[href^="#/"]')?.getAttribute('href')
    if (target) preloadRoute(parseRoute(target))
  },
  { passive: true, capture: true },
)

// Le service worker n'existe que dans le build de production.
if (import.meta.env.PROD) startPwa()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
