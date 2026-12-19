/** Icônes en SVG inline : traits simples, dessinés pour Lanelab. */
import type { ReactNode } from 'react'

const paths = {
  matchups: <path d="M4 4l10.5 10.5M12.5 17.5l5-5M16 16l4 4M20 4L9.5 14.5M6.5 12.5l5 5M8 16l-4 4" />,
  champions: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  learn: <path d="M12 6.5C10 5 7.5 4.5 4 4.5v13c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2v-13c-3.5 0-6 .5-8 2zM12 6.5v13" />,
  quiz: (
    <>
      <rect x="4" y="8" width="12" height="12" rx="2.5" />
      <path d="M8 8V6.5A2.5 2.5 0 0 1 10.5 4h7A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H16" />
    </>
  ),
  stats: <path d="M5 20v-9M12 20V4M19 20v-6" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="5.6" />
      <circle cx="12" cy="12" r="1.9" />
      <circle cx="12" cy="12" r="8.4" strokeWidth="2.6" strokeDasharray="2.7 3.898" strokeLinecap="butt" />
    </>
  ),
  star: <path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8L3.6 9.7l5.8-.8z" />,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  chevronDown: <path d="M6 9l6 6 6-6" />,
  chevronRight: <path d="M9 6l6 6-6 6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M20 20l-4.3-4.3" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  bolt: <path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" />,
  alert: <path d="M12 4l9 15.5H3zM12 10v4.5M12 17.2v.2" />,
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r=".6" fill="currentColor" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  undo: <path d="M8 6l-4 4 4 4M4 10h10a5.5 5.5 0 0 1 0 11h-3" />,
  trash: <path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10.5 11v5M13.5 11v5" />,
  download: <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />,
  upload: <path d="M12 16V5M7 9.5l5-5 5 5M5 20h14" />,
  share: <path d="M12 15V4M8 7.5l4-4 4 4M7 11H5.5v9h13v-9H17" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  more: (
    <>
      <circle cx="5.5" cy="12" r="1.2" fill="currentColor" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      <circle cx="18.5" cy="12" r="1.2" fill="currentColor" />
    </>
  ),
  external: <path d="M14 5h5v5M19 5l-8 8M11 6H6v12h12v-5" />,
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5M12 8v.2" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2.5" />
      <path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8" />
    </>
  ),
  refresh: <path d="M20 5v5h-5M4 19v-5h5M19.2 10A7.5 7.5 0 0 0 5.6 7.6M4.8 14a7.5 7.5 0 0 0 13.6 2.4" />,
  flag: <path d="M5 21V4M5 5h12l-2.5 4 2.5 4H5" />,
  draft: <path d="M4 6h9M4 12h9M4 18h5M15 15.5l2.5 2.5 4.5-5" />,
  sort: <path d="M7 5v14M4 16l3 3 3-3M14 6h6M14 12h4M14 18h2" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />,
  cross: <path d="M7 7l10 10M17 7L7 17" />,
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  pause: <path d="M8.5 5.5v13M15.5 5.5v13" />,
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof paths

interface IconProps {
  name: IconName
  /** Taille en rem (défaut : 1.25). */
  size?: number
  filled?: boolean
  className?: string
}

export function Icon({ name, size = 1.25, filled = false, className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width={`${size}rem`}
      height={`${size}rem`}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  )
}

/** Le symbole Lanelab : les lanes du bord (un L) et la mid lane en accent. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="var(--surface-2)" />
      <path d="M10 8.5V22h13.5" fill="none" stroke="var(--text)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 16l7-7" fill="none" stroke="var(--accent)" strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  )
}
