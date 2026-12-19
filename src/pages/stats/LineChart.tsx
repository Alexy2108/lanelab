/**
 * Courbe d'une seule série, en SVG : ligne de 2 px, grille fine, repères lisibles, point final cerclé.
 * Le doigt (ou la souris) glisse le long de la courbe et la bulle donne la valeur la plus proche ;
 * au clavier, les flèches font la même chose. Les valeurs restent lisibles sans survol dans le tableau.
 */
import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'

export interface ChartPoint {
  /** Position horizontale (numéro de partie, date…), croissante. */
  x: number
  y: number
  /** Valeur affichée dans la bulle. */
  value: string
  /** Contexte sous la valeur : date, bilan. */
  sub: string
}

export interface Tick {
  v: number
  label: string
}

interface LineChartProps {
  points: readonly ChartPoint[]
  domain: readonly [number, number]
  ticks: readonly Tick[]
  /** Ligne de repère en pointillés (50 %), nommée par son repère. */
  reference?: number
  /** Repères sous l'axe : début et fin. */
  from: string
  to: string
  /** Nom accessible : ce que montre la courbe, en une phrase. */
  label: string
  /** Lavis sous la courbe (seulement quand l'axe part de zéro). */
  area?: boolean
  /** Un point par valeur (peu de points) plutôt que le seul point final. */
  dots?: boolean
  height?: number
}

const PAD = { top: 10, right: 10, bottom: 10 }
/** Largeur approchée d'un repère (11 px, chiffres tabulaires) : la gouttière à gauche se cale dessus. */
const tickWidth = (label: string) => label.length * 6.4 + 10

/** Largeur du conteneur, suivie quand l'écran tourne ou que la colonne change. */
function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.round(entry.contentRect.width))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

export function LineChart({ points, domain, ticks, reference, from, to, label, area = false, dots = false, height = 168 }: LineChartProps) {
  const [box, width] = useWidth<HTMLDivElement>(340)
  const [active, setActive] = useState<number | null>(null)
  const tipId = useId()
  const left = Math.ceil(Math.max(16, ...ticks.map((t) => tickWidth(t.label))))
  const plotW = Math.max(1, width - left - PAD.right)
  const plotH = height - PAD.top - PAD.bottom
  const [x0, x1] = [points[0]?.x ?? 0, points.at(-1)?.x ?? 1]
  const sx = (x: number) => left + 6 + (x1 === x0 ? plotW / 2 : ((x - x0) / (x1 - x0)) * (plotW - 6))
  const sy = (y: number) => PAD.top + (1 - (y - domain[0]) / (domain[1] - domain[0] || 1)) * plotH
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('')
  const floor = PAD.top + plotH
  const wash = points.length > 1 ? `${line}L${sx(x1).toFixed(1)},${floor}L${sx(x0).toFixed(1)},${floor}Z` : ''
  const last = points.at(-1)
  const shown = active !== null ? points[active] : undefined

  const nearest = (clientX: number, rect: DOMRect) => {
    const x = clientX - rect.left
    let best = 0
    points.forEach((p, i) => {
      if (Math.abs(sx(p.x) - x) < Math.abs(sx(points[best]!.x) - x)) best = i
    })
    return best
  }
  const onPointer = (e: PointerEvent<SVGSVGElement>) => setActive(nearest(e.clientX, e.currentTarget.getBoundingClientRect()))
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -points.length, End: points.length }[e.key]
    if (step === undefined || points.length === 0) return
    e.preventDefault()
    const start = active ?? points.length - 1
    setActive(Math.max(0, Math.min(points.length - 1, start + step)))
  }

  // La bulle reste dans le cadre, au-dessus du point.
  const tipLeft = shown ? Math.max(56, Math.min(width - 56, sx(shown.x))) : 0

  return (
    <div className="chart" ref={box}>
      <div
        className="chart__frame"
        tabIndex={points.length > 0 ? 0 : -1}
        role="group"
        aria-label={label}
        aria-describedby={shown ? tipId : undefined}
        onKeyDown={onKey}
        onBlur={() => setActive(null)}
      >
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          aria-hidden="true"
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setActive(null)}
          onPointerCancel={() => setActive(null)}
        >
          {ticks.map((t) => (
            <line key={t.v} className={t.v === reference ? 'chart__ref' : 'chart__grid'} x1={left} x2={width - PAD.right} y1={sy(t.v)} y2={sy(t.v)} />
          ))}
          {area && wash && <path className="chart__area" d={wash} />}
          {points.length > 1 && <path className="chart__line" d={line} pathLength={1} />}
          {dots &&
            points.map((p, i) => <circle key={i} className="chart__dot chart__dot--small" cx={sx(p.x)} cy={sy(p.y)} r={4} style={{ animationDelay: `${(i / points.length) * 500}ms` }} />)}
          {ticks.map((t) => (
            <text key={t.v} className="chart__tick" x={left - 8} y={sy(t.v)} textAnchor="end" dominantBaseline="middle">
              {t.label}
            </text>
          ))}
          {shown && <line className="chart__cross" x1={sx(shown.x)} x2={sx(shown.x)} y1={PAD.top} y2={floor} />}
          {last && <circle className="chart__dot chart__dot--end" cx={sx(last.x)} cy={sy(last.y)} r={5} />}
          {shown && <circle className="chart__dot chart__dot--on" cx={sx(shown.x)} cy={sy(shown.y)} r={5} />}
        </svg>
        {shown && (
          <div className="chart__tip" id={tipId} role="status" style={{ left: tipLeft, top: Math.max(0, sy(shown.y) - 62) }}>
            <strong className="num">{shown.value}</strong>
            <span>{shown.sub}</span>
          </div>
        )}
      </div>
      <div className="chart__axis" aria-hidden="true" style={{ paddingLeft: left, paddingRight: PAD.right }}>
        <span>{from}</span>
        <span>{to}</span>
      </div>
    </div>
  )
}

/** Les valeurs de la courbe, sans survol : un tableau replié sous le graphique. */
export function ChartTable({ caption, head, rows, children }: { caption: string; head: [string, string]; rows: readonly (readonly [string, string, ReactNode?])[]; children?: ReactNode }) {
  return (
    <details className="chart__table">
      <summary>Voir les valeurs</summary>
      <div className="chart__scroll">
        <table className="table">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{head[0]}</th>
              <th scope="col" className="is-num">
                {head[1]}
              </th>
              {rows.some((r) => r[2]) && (
                <th scope="col">
                  <span className="sr-only">Action</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{r[0]}</td>
                <td className="is-num num">{r[1]}</td>
                {r[2] && <td className="chart__act">{r[2]}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {children}
    </details>
  )
}
