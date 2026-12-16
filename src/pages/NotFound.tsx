import { Link } from '../components/Link.tsx'
import { Page } from '../components/Shell.tsx'
import { EmptyState } from '../components/ui.tsx'

export function NotFoundPage() {
  return (
    <Page title="Page introuvable" back={{ name: 'home' }}>
      <EmptyState title="Cette page n'existe pas" icon="search">
        <Link to={{ name: 'home' }} className="text-link">
          Revenir aux matchups
        </Link>
      </EmptyState>
    </Page>
  )
}
