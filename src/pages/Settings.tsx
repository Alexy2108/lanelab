/** Réglages : apparence, données personnelles, à propos. */
import { useRef, useState } from 'react'
import { INDEX } from '../app/content.ts'
import { beep } from '../app/beep.ts'
import { useOfflineReady } from '../app/pwa.ts'
import { buzz, HAPTIC, viewTransition } from '../app/motion.ts'
import { appState, setPrefs, THEMES, useAppState, usePrefs } from '../app/stores.ts'
import { toast } from '../app/toast.ts'
import { Icon } from '../components/Icon.tsx'
import { Page } from '../components/Shell.tsx'
import { typo } from '../lib/format.ts'
import { Button, Dialog, SectionTitle, Segmented, Switch } from '../components/ui.tsx'
import { countNew, emptyState, liveGames, liveNotes, liveReviews, mergeStates, parseImport, toExportFile } from '../lib/state.ts'

const RIOT_NOTICE =
  "Lanelab n'est pas approuvé par Riot Games et ne reflète pas les opinions de Riot Games ni de quiconque impliqué officiellement dans la production ou la gestion des propriétés de Riot Games. Riot Games et toutes les propriétés associées sont des marques commerciales ou des marques déposées de Riot Games, Inc."

const SOURCE_KINDS: Record<string, string> = {
  sheet: 'Feuille de matchups', guide: 'Guide', video: 'Vidéo', stats: 'Statistiques', wiki: 'Wiki', official: 'Officiel',
}

function exportName(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `lanelab-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`
}

export function SettingsPage() {
  const prefs = usePrefs()
  const state = useAppState()
  const offlineReady = useOfflineReady()
  const fileInput = useRef<HTMLInputElement>(null)
  const [confirmReset, setConfirmReset] = useState(false)

  const games = liveGames(state).length
  const favorites = Object.values(state.favorites).filter((f) => f.on).length
  const cards = Object.keys(state.cards).length
  const reviews = liveReviews(state).length
  const notes = liveNotes(state).length

  const makeFile = (): File => {
    const now = new Date()
    const text = JSON.stringify(toExportFile(state, now.getTime()), null, 2)
    return new File([text], exportName(now), { type: 'application/json' })
  }
  const download = () => {
    const file = makeFile()
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    toast('Export téléchargé')
  }
  const file = typeof File === 'function' && typeof navigator.canShare === 'function' ? makeFile() : null
  const canShare = file !== null && navigator.canShare({ files: [file] })
  const share = async () => {
    if (!file) return
    try {
      await navigator.share({ files: [file], title: 'Mes données Lanelab' })
    } catch {
      // partage annulé : rien à faire
    }
  }
  const importFile = async (picked: File | undefined) => {
    if (!picked) return
    let incoming = null
    try {
      incoming = parseImport(await picked.text())
    } catch {
      incoming = null
    }
    if (!incoming) {
      toast("Ce fichier n'est pas un export Lanelab")
      return
    }
    const fresh = countNew(state, incoming)
    appState.set(mergeStates(state, incoming))
    const parts = [
      fresh.games && `${fresh.games} partie${fresh.games > 1 ? 's' : ''}`,
      fresh.favorites && `${fresh.favorites} favori${fresh.favorites > 1 ? 's' : ''}`,
      fresh.cards && `${fresh.cards} carte${fresh.cards > 1 ? 's' : ''} de quiz`,
      fresh.reviews && `${fresh.reviews} bilan${fresh.reviews > 1 ? 's' : ''}`,
      fresh.notes && `${fresh.notes} note${fresh.notes > 1 ? 's' : ''}`,
      fresh.ranks && `${fresh.ranks} rang${fresh.ranks > 1 ? 's' : ''} noté${fresh.ranks > 1 ? 's' : ''}`,
    ].filter(Boolean)
    toast(parts.length ? `Import fusionné : ${parts.join(', ')}` : 'Rien de nouveau dans ce fichier')
  }

  return (
    <Page title="Réglages" back={{ name: 'home' }}>
      <SectionTitle>Thème</SectionTitle>
      <div className="themes" role="radiogroup" aria-label="Thème">
        {THEMES.map((theme) => (
          <button
            type="button"
            key={theme.id}
            role="radio"
            aria-checked={prefs.theme === theme.id}
            className="theme"
            data-theme={theme.id}
            onClick={() => {
              // Fondu d'un thème à l'autre plutôt qu'une coupure nette.
              if (prefs.theme !== theme.id) viewTransition('theme', () => setPrefs({ theme: theme.id }))
            }}
          >
            <span className="theme__preview" aria-hidden="true">
              <span className="theme__line theme__line--title" />
              <span className="theme__line" />
              <span className="theme__row">
                <span className="theme__dot" />
                <span className="theme__pill" />
              </span>
            </span>
            <span className="theme__name">
              {theme.name}
              {prefs.theme === theme.id && <Icon name="check" size={1} />}
            </span>
            <span className="theme__hint">{theme.hint}</span>
          </button>
        ))}
      </div>

      <SectionTitle>Taille du texte</SectionTitle>
      <Segmented
        label="Taille du texte"
        value={prefs.textSize}
        onChange={(textSize) => setPrefs({ textSize })}
        options={[
          { value: 'normal', label: 'Normale' },
          { value: 'large', label: 'Grande' },
        ]}
      />

      <SectionTitle>Mouvement</SectionTitle>
      <div className="card stack">
        <div className="setting">
          <div className="switch__text">
            <span className="switch__label" id="motion-label">
              Animations
            </span>
            <span className="switch__hint">{typo('« Automatiques » suit le réglage de ton téléphone. « Réduites » coupe les transitions et les effets.')}</span>
          </div>
          <Segmented
            label="Animations"
            value={prefs.motion}
            onChange={(motion) => setPrefs({ motion })}
            options={[
              { value: 'auto', label: 'Automatiques' },
              { value: 'reduced', label: 'Réduites' },
            ]}
          />
        </div>
        <Switch
          label="Vibrations"
          hint="Un retour sous le doigt quand tu lances un chrono, qu'il se termine ou que tu enregistres un résultat (Android)."
          checked={prefs.vibrations}
          onChange={(vibrations) => {
            setPrefs({ vibrations })
            if (vibrations) buzz(HAPTIC.start)
          }}
        />
        <Switch
          label="Bip de fin de chrono"
          hint="Un son court quand un chrono de sort d'invocateur revient. Utile sur iPhone, qui ne fait pas vibrer une web app. Le mode silencieux coupe le son."
          checked={prefs.beep}
          onChange={(on) => {
            setPrefs({ beep: on })
            if (on) beep(true)
          }}
        />
      </div>

      <SectionTitle>Sessions</SectionTitle>
      <div className="card stack">
        <Switch
          label="Garde-fou anti-tilt"
          hint="Après deux défaites de suite, trois défaites dans la journée ou 2 h 30 de jeu, un message te propose une pause. Il se ferme d'un toucher et n'apparaît jamais en mode en game."
          checked={prefs.guard}
          onChange={(guard) => setPrefs({ guard })}
        />
      </div>

      <SectionTitle>Mes données</SectionTitle>
      <div className="card stack">
        <p className="num">
          {games} partie{games > 1 ? 's' : ''} · {favorites} favori{favorites > 1 ? 's' : ''} · {cards} carte{cards > 1 ? 's' : ''} de quiz vue
          {cards > 1 ? 's' : ''} · {reviews} bilan{reviews > 1 ? 's' : ''} · {notes} note{notes > 1 ? 's' : ''}
        </p>
        <p className="muted small">
          Tout est enregistré sur cet appareil. Exporte un fichier pour le sauvegarder ou le transférer : l'import fusionne sans créer de doublon.
        </p>
        {!appState.persisted() && (
          <p className="c-danger small" role="alert">
            Le stockage du navigateur est indisponible (navigation privée ou espace plein) : tes données seront perdues à la fermeture de la page.
          </p>
        )}
        <div className="row row--wrap">
          <Button icon="download" onClick={download}>
            Exporter
          </Button>
          {canShare && (
            <Button icon="share" onClick={() => void share()}>
              Partager
            </Button>
          )}
          <Button icon="upload" onClick={() => fileInput.current?.click()}>
            Importer
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            tabIndex={-1}
            aria-label="Fichier d'export à importer"
            onChange={(e) => {
              void importFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <Button variant="danger" icon="trash" onClick={() => setConfirmReset(true)}>
            Tout effacer
          </Button>
        </div>
      </div>
      <Dialog open={confirmReset} onClose={() => setConfirmReset(false)} title="Tout effacer ?">
        <div className="stack">
          <p>Tes parties et leurs débriefs, tes favoris, notes, rangs, bilans et ta progression au quiz seront supprimés de cet appareil. Pense à exporter avant.</p>
          <div className="row">
            <Button
              variant="danger"
              className="grow"
              onClick={() => {
                appState.set(emptyState())
                setConfirmReset(false)
                toast('Données effacées')
              }}
            >
              Effacer
            </Button>
            <Button variant="soft" className="grow" onClick={() => setConfirmReset(false)}>
              Annuler
            </Button>
          </div>
        </div>
      </Dialog>

      <SectionTitle>À propos</SectionTitle>
      <div className="card stack">
        <dl className="about">
          <div>
            <dt>Version de l'app</dt>
            <dd className="num">{__APP_VERSION__}</dd>
          </div>
          <div>
            <dt>Patch du contenu</dt>
            <dd className="num">{INDEX.patch ?? 'inconnu'}</dd>
          </div>
          <div>
            <dt>Contenu</dt>
            <dd className="num">
              {INDEX.sheets.length} fiche{INDEX.sheets.length > 1 ? 's' : ''}, {INDEX.guides.length} guide{INDEX.guides.length > 1 ? 's' : ''},{' '}
              {INDEX.lessons.length} leçon{INDEX.lessons.length > 1 ? 's' : ''}
              {INDEX.drafts && ' (brouillons inclus)'}
            </dd>
          </div>
          <div>
            <dt>Hors ligne</dt>
            <dd>{offlineReady || navigator.serviceWorker?.controller ? 'Disponible sans connexion' : 'Après la première visite'}</dd>
          </div>
        </dl>
      </div>

      <SectionTitle aside={INDEX.sources.length > 0 ? <small className="num">{INDEX.sources.length}</small> : undefined}>Sources</SectionTitle>
      {INDEX.sources.length === 0 ? (
        <p className="muted">Les sources citées par les fiches apparaîtront ici.</p>
      ) : (
        <ul className="sourcelist">
          {INDEX.sources.map((source) => (
            <li key={source.id}>
              <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-link">
                {source.title}
              </a>
              <span className="muted small">
                {' '}
                {[SOURCE_KINDS[source.kind], source.author].filter(Boolean).join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="notice">{RIOT_NOTICE}</p>
    </Page>
  )
}
