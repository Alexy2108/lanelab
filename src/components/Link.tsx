import type { AnchorHTMLAttributes } from 'react'
import { href } from '../lib/routes.ts'
import type { Route } from '../lib/routes.ts'

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: Route
}

/** Lien interne : une vraie ancre, donc clic droit, nouvel onglet et clavier fonctionnent. */
export function Link({ to, ...rest }: LinkProps) {
  return <a href={href(to)} {...rest} />
}
