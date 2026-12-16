import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { Icon } from './Icon.tsx'

interface Props {
  children: ReactNode
}

interface State {
  failed: boolean
}

/**
 * Filet de sécurité par page : une erreur d'affichage ne vide pas tout l'écran,
 * la navigation reste utilisable. La clé posée par l'appelant remet la page à zéro
 * dès qu'on change de route.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[lanelab] erreur d’affichage', error, info.componentStack)
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return (
      <main id="main" className="main" tabIndex={-1}>
        <div className="empty" role="alert">
          <Icon name="alert" size={1.75} />
          <p className="empty__title">Cette page ne s'affiche pas</p>
          <div className="empty__text">
            <p>Le reste de l'app fonctionne. Recharge la page, ou reviens aux matchups.</p>
            <p className="row row--wrap" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn btn--primary" onClick={() => location.reload()}>
                Recharger
              </button>
              <a className="btn btn--soft" href="#/">
                Matchups
              </a>
            </p>
          </div>
        </div>
      </main>
    )
  }
}
