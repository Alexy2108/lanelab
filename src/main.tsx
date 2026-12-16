import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { startPwa } from './app/pwa.ts'
import { applyPrefs, prefs } from './app/stores.ts'
import './styles/tokens.css'
import './styles/base.css'
import './styles/shell.css'
import './styles/components.css'
import './styles/home.css'
import './styles/sheet.css'
import './styles/game.css'
import './styles/pages.css'

applyPrefs(prefs.get())
prefs.subscribe(() => applyPrefs(prefs.get()))

// Le service worker n'existe que dans le build de production.
if (import.meta.env.PROD) startPwa()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
