/** Habillage commun : barre du haut de chaque page, navigation, messages. */
import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { reloadForUpdate, useNeedRefresh } from '../app/pwa.ts'
import { Link } from './Link.tsx'
import { goBack } from '../app/router.ts'
import { dismiss, useToasts } from '../app/toast.ts'
import { tabOf } from '../lib/routes.ts'
import type { Route, TabId } from '../lib/routes.ts'
import { Icon, Logo } from './Icon.tsx'
import type { IconName } from './Icon.tsx'
import { IconButton } from './ui.tsx'

interface PageProps {
  /** Titre de la page : barre du haut, <h1> et titre de l'onglet du navigateur. */
  title: string
  /** Affiche une flèche de retour vers cette route (pages de détail). */
  back?: Route
  /** Boutons à droite du titre. */
  actions?: ReactNode
  /** Page de premier niveau : logo à la place du titre sur mobile, et roue des réglages. */
  home?: boolean
  wide?: boolean
  children: ReactNode
}

export function Page({ title, back, actions, home = false, wide = false, children }: PageProps) {
  useEffect(() => {
    document.title = home && title === 'Matchups' ? 'Lanelab' : `${title} · Lanelab`
  }, [title, home])
  return (
    <>
      <header className={`topbar${wide ? ' topbar--wide' : ''}`}>
        {back && <IconButton icon="back" label="Retour" onClick={() => goBack(back)} />}
        <h1 className="topbar__title">{title}</h1>
        <div className="topbar__actions">
          {actions}
          {!back && (
            <Link to={{ name: 'settings' }} className="icon-btn only-mobile" aria-label="Réglages" title="Réglages">
              <Icon name="settings" />
            </Link>
          )}
        </div>
      </header>
      <main id="main" className={`main${wide ? ' main--wide' : ''}`} tabIndex={-1}>
        {children}
      </main>
    </>
  )
}

const TABS: { id: TabId; label: string; icon: IconName; to: Route }[] = [
  { id: 'matchups', label: 'Matchups', icon: 'matchups', to: { name: 'home' } },
  { id: 'champions', label: 'Champions', icon: 'champions', to: { name: 'champions' } },
  { id: 'learn', label: 'Apprendre', icon: 'learn', to: { name: 'learn' } },
  { id: 'quiz', label: 'Quiz', icon: 'quiz', to: { name: 'quiz' } },
  { id: 'stats', label: 'Suivi', icon: 'stats', to: { name: 'stats' } },
]

/** Barre d'onglets en bas sur mobile, colonne latérale à partir de 900 px. */
export function Nav({ route }: { route: Route }) {
  const active = tabOf(route)
  return (
    <nav className="nav" aria-label="Navigation principale">
      <Link to={{ name: 'home' }} className="nav__brand wordmark" aria-label="Lanelab, accueil">
        <Logo />
        Lanelab
      </Link>
      <ul className="nav__list">
        {TABS.map((tab) => (
          <li key={tab.id}>
            <Link to={tab.to} className="nav__item" aria-current={active === tab.id ? 'page' : undefined}>
              <Icon name={tab.icon} />
              <span>{tab.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="nav__spacer" />
      <Link to={{ name: 'settings' }} className="nav__item nav__item--settings" aria-current={route.name === 'settings' ? 'page' : undefined}>
        <Icon name="settings" />
        <span>Réglages</span>
      </Link>
    </nav>
  )
}

/** Messages éphémères et invite « Nouvelle version disponible ». */
export function Toasts() {
  const toasts = useToasts()
  const needRefresh = useNeedRefresh()
  return (
    <div className="toasts">
      {needRefresh && (
        <div className="toast" role="status">
          <span>Nouvelle version disponible</span>
          <button type="button" className="toast__action" onClick={reloadForUpdate}>
            Recharger
          </button>
        </div>
      )}
      <div aria-live="polite">
        {toasts.map((t) => (
          <div className={`toast${t.action ? '' : ' toast--plain'}`} key={t.id}>
            <span>{t.text}</span>
            {t.action && (
              <button
                type="button"
                className="toast__action"
                onClick={() => {
                  t.action!.run()
                  dismiss(t.id)
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
