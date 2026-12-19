/**
 * Courbe de progression du Suivi : victoires sur les 20 dernières parties (toutes ou d'un champion)
 * et LP notés à la main. Chargée à part : le reste du Suivi s'affiche sans attendre le graphique.
 */
import { useMemo, useState } from 'react'
import { MINE, championName } from '../../app/content.ts'
import { act, useAppState } from '../../app/stores.ts'
import { toast } from '../../app/toast.ts'
import { buzz, HAPTIC } from '../../app/motion.ts'
import { ChampionIcon } from '../../components/ChampionIcon.tsx'
import { RankInput } from '../../components/RankInput.tsx'
import type { RankValue } from '../../components/RankInput.tsx'
import { Button, Dialog, IconButton, SectionTitle } from '../../components/ui.tsx'
import { ROLLING_MIN, ROLLING_WINDOW, rollingWinrate } from '../../lib/coach.ts'
import { formatDay, formatRank, formatRate, formatTier } from '../../lib/format.ts'
import { deleteRank, liveRanks, rankAt, rankValue, restoreRank, setRank } from '../../lib/state.ts'
import type { GameRecord, RankEntry } from '../../lib/state.ts'
import { ChartTable, LineChart } from './LineChart.tsx'
import type { ChartPoint, Tick } from './LineChart.tsx'
import './progress.css'

export default function Progress({ games }: { games: readonly GameRecord[] }) {
  return (
    <section aria-labelledby="stats-progress" className="progress">
      <SectionTitle id="stats-progress">Ta progression</SectionTitle>
      <div className="stack">
        <WinrateCard games={games} />
        <LpCard />
      </div>
    </section>
  )
}

const WR_TICKS: Tick[] = [
  { v: 0, label: '0 %' },
  { v: 0.25, label: '' },
  { v: 0.5, label: '50 %' },
  { v: 0.75, label: '' },
  { v: 1, label: '100 %' },
]

function WinrateCard({ games }: { games: readonly GameRecord[] }) {
  const [champion, setChampion] = useState<string | null>(null)
  const champions = MINE.map((c) => c.id).filter((id) => games.filter((g) => g.me === id).length >= ROLLING_MIN)
  const scope = champion && champions.includes(champion) ? champion : null
  const series = useMemo(() => rollingWinrate(scope ? games.filter((g) => g.me === scope) : games), [games, scope])
  const last = series.at(-1)
  const before = series.length > ROLLING_WINDOW ? series[series.length - 1 - ROLLING_WINDOW] : undefined
  const delta = last && before ? Math.round((last.rate - before.rate) * 100) : null
  const points: ChartPoint[] = series.map((p) => {
    const wins = Math.round(p.rate * p.window)
    return { x: p.n, y: p.rate, value: formatRate(p.rate), sub: `${wins}V ${p.window - wins}D · ${formatDay(p.ts)}` }
  })
  const who = scope ? ` avec ${championName(scope)}` : ''

  return (
    <div className="card progress__card">
      {champions.length > 1 && (
        <div className="chips progress__chips" role="group" aria-label="Champion">
          <button type="button" className="chip" aria-pressed={scope === null} onClick={() => setChampion(null)}>
            Tous
          </button>
          {champions.map((id) => (
            <button type="button" key={id} className="chip chip--champ" aria-pressed={scope === id} onClick={() => setChampion(id)}>
              <ChampionIcon id={id} size={1.25} />
              {championName(id)}
            </button>
          ))}
        </div>
      )}
      {last ? (
        <>
          <p className="progress__head">
            <strong className="progress__value num">{formatRate(last.rate)}</strong>
            <span className="progress__what">
              de victoires sur tes {last.window} dernières parties{who}
              {delta !== null && (
                <span className={`progress__delta num ${delta > 0 ? 'is-up' : delta < 0 ? 'is-down' : ''}`}>
                  {delta > 0 ? '+' : delta < 0 ? '−' : ''}
                  {Math.abs(delta)} pts sur les {ROLLING_WINDOW} d'avant
                </span>
              )}
            </span>
          </p>
          <LineChart
            key={scope ?? 'all'}
            points={points}
            domain={[0, 1]}
            ticks={WR_TICKS}
            reference={0.5}
            area
            from={formatDay(series[0]!.ts)}
            to={formatDay(last.ts)}
            label={`Victoires sur ${ROLLING_WINDOW} parties glissantes${who} : de ${formatRate(series[0]!.rate)} à ${formatRate(last.rate)}, sur ${series.length} points. Flèches gauche et droite pour lire chaque point.`}
          />
          <ChartTable
            caption={`Victoires sur ${ROLLING_WINDOW} parties glissantes${who}`}
            head={['Après la partie', 'Victoires']}
            rows={[...series].reverse().map((p) => [`n° ${p.n} · ${formatDay(p.ts)}`, formatRate(p.rate)] as const)}
          />
        </>
      ) : (
        <p className="muted small">
          La courbe apparaît après {ROLLING_MIN} parties{who}. Chaque point donne ta part de victoires sur les {ROLLING_WINDOW} parties d'avant.
        </p>
      )}
    </div>
  )
}

/** Repères de l'axe des LP : les divisions quand l'écart est court, les paliers sinon. */
function lpTicks(lo: number, hi: number): Tick[] {
  const span = hi - lo
  const step = span <= 600 ? 100 : span <= 1600 ? 400 : 800
  const ticks: Tick[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    const r = rankAt(v)
    ticks.push({ v, label: r.tier === 'master' ? (r.lp ? `Maître ${r.lp}` : 'Maître') : formatTier(r.tier, r.div) })
  }
  return ticks
}

function LpCard() {
  const state = useAppState()
  const ranks = useMemo(() => liveRanks(state), [state])
  const [open, setOpen] = useState(false)
  const last = ranks.at(-1)
  const first = ranks[0]
  const values = ranks.map(rankValue)
  const lo = Math.floor((Math.min(...values) - 30) / 100) * 100
  const hi = Math.max(lo + 200, Math.ceil((Math.max(...values) + 30) / 100) * 100)
  const delta = last && first && ranks.length > 1 ? rankValue(last) - rankValue(first) : null
  const points: ChartPoint[] = ranks.map((r, i) => ({ x: i, y: values[i]!, value: formatRank(r), sub: formatDay(r.ts) }))

  const remove = (rank: RankEntry) => {
    act((s, now) => deleteRank(s, rank.id, now))
    toast('Rang supprimé', { action: { label: 'Annuler', run: () => act((s, now) => restoreRank(s, rank.id, now)) } })
  }

  return (
    <div className="card progress__card">
      {last ? (
        <p className="progress__head">
          <strong className="progress__value progress__value--rank">{formatRank(last)}</strong>
          <span className="progress__what">
            noté {formatDay(last.ts)}
            {delta !== null && first && (
              <span className={`progress__delta num ${delta > 0 ? 'is-up' : delta < 0 ? 'is-down' : ''}`}>
                {delta > 0 ? '+' : delta < 0 ? '−' : ''}
                {Math.abs(delta)} LP depuis {formatDay(first.ts)}
              </span>
            )}
          </span>
        </p>
      ) : (
        <p className="progress__head">
          <strong className="progress__value progress__value--rank">Tes LP</strong>
          <span className="progress__what">Facultatif : note ton rang de temps en temps, après une partie ou ici, et ta courbe se dessine.</span>
        </p>
      )}
      {ranks.length > 1 && (
        <LineChart
          points={points}
          domain={[lo, hi]}
          ticks={lpTicks(lo, hi)}
          dots={ranks.length <= 30}
          from={formatDay(ranks[0]!.ts)}
          to={formatDay(last!.ts)}
          label={`Tes LP : de ${formatRank(first!)} à ${formatRank(last!)}, ${ranks.length} rangs notés. Flèches gauche et droite pour lire chaque point.`}
        />
      )}
      {ranks.length === 1 && <p className="muted small">Note ton rang une autre fois pour voir la courbe.</p>}
      <div className="progress__actions">
        <Button variant="soft" icon="plus" onClick={() => setOpen(true)}>
          Noter mon rang
        </Button>
      </div>
      {ranks.length > 0 && (
        <ChartTable
          caption="Tes rangs notés"
          head={['Date', 'Rang']}
          rows={[...ranks].reverse().map((r) => [formatDay(r.ts), formatRank(r), <IconButton key={r.id} icon="trash" label={`Supprimer ${formatRank(r)}, ${formatDay(r.ts)}`} onClick={() => remove(r)} />] as const)}
        />
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title="Noter mon rang">
        {open && <RankForm start={last ? { tier: last.tier, div: last.div, lp: last.lp } : { tier: 'gold', div: 4, lp: 0 }} onDone={() => setOpen(false)} />}
      </Dialog>
    </div>
  )
}

function RankForm({ start, onDone }: { start: RankValue; onDone: () => void }) {
  const [rank, setRankValue] = useState<RankValue>(start)
  const save = () => {
    act((s, now) => setRank(s, rank, now))
    buzz(HAPTIC.tap)
    toast(`Rang noté : ${formatRank(rank)}`)
    onDone()
  }
  return (
    <div className="stack">
      <p className="muted small">Ton rang en ce moment, tel que le client l'affiche.</p>
      <RankInput value={rank} onChange={setRankValue} />
      <Button variant="primary" block onClick={save}>
        Enregistrer
      </Button>
    </div>
  )
}
