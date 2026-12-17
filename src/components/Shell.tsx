/** Habillage commun : barre du haut de chaque page, navigation, messages. */
import { useEffect } from 'react'
import type { CSSProperties, ReactNode } from 'react'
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
  /**
   * Sur mobile, quand la page a défilé au-delà de son en-tête : ce résumé remplace le titre dans la
   * barre du haut (purement visuel, le <h1> ne change pas) et `compactActions` rejoint les boutons.
   */
  compact?: { active: boolean; title: ReactNode; actions?: ReactNode }
  /** Page de premier niveau : logo à la place du titre sur mobile, et roue des réglages. */
  home?: boolean
  wide?: boolean
  children: ReactNode
}

export function Page({ title, back, actions, compact, home = false, wide = false, children }: PageProps) {
  useEffect(() => {
    document.title = home && title === 'Matchups' ? 'Lanelab' : `${title} · Lanelab`
  }, [title, home])
  return (
    <>
      <header className={`topbar${wide ? ' topbar--wide' : ''}${compact?.active ? ' is-compact' : ''}`}>
        {back && <IconButton icon="back" label="Retour" onClick={() => goBack(back)} />}
        <div className="topbar__titles">
          <h1 className="topbar__title">{title}</h1>
          {compact && (
            <div className="topbar__compact" aria-hidden="true">
              {compact.title}
            </div>
          )}
        </div>
        <div className="topbar__actions">
          {/* Hors de l'en-tête compact, le raccourci est masqué : ni focus, ni lecteur d'écran (le bouton de la page suffit). */}
          {compact?.actions && (
            <div className="topbar__extra" inert={!compact.active} aria-hidden={!compact.active || undefined}>
              {compact.actions}
            </div>
          )}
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
  const index = TABS.findIndex((tab) => tab.id === active)
  return (
    <nav className="nav" aria-label="Navigation principale">
      <Link to={{ name: 'home' }} className="nav__brand wordmark" aria-label="Lanelab, accueil">
        <Logo />
        Lanelab
      </Link>
      <ul className="nav__list" style={{ '--tab': Math.max(0, index) } as CSSProperties}>
        {/* Le trait qui glisse sous l'onglet actif (mobile). Décoratif : l'onglet actif porte aria-current. */}
        <li className={`nav__indicator${index < 0 ? ' is-off' : ''}`} role="presentation" aria-hidden="true" />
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
      <div aria-live="polite" className="toasts__live">
        {toasts.map((t) => (
          <div className={`toast${t.action ? '' : ' toast--plain'}${t.leaving ? ' is-leaving' : ''}`} key={t.id}>
            <span>{t.text}</span>
            {t.action && (
              <button
                type="button"
                className="toast__action"
                disabled={t.leaving}
                onClick={() => {
                  t.action!.run()
                  dismiss(t.id)
                }}
              >
                {t.action.label}
              </button>
            )}
            {/* Le temps qu'il reste pour agir (« Annuler »), en trait qui se vide. */}
            {t.action && t.duration > 0 && !t.leaving && (
              <span className="toast__time" style={{ animationDuration: `${t.duration}ms` }} aria-hidden="true" />
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
