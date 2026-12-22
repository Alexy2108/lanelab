/**
 * Valide tout le contenu de `data/` : schéma, longueurs, et références croisées
 * (champions, runes, objets, builds, sources).
 *
 *   node scripts/validate.ts                 tout valider
 *   node scripts/validate.ts data/matchups/Katarina/Ahri.json [...]   seulement ces fichiers
 *   node scripts/validate.ts --strict        refuse aussi les contenus `draft` et les avertissements
 *
 * Code de sortie 1 s'il y a au moins une erreur.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ZodType } from 'zod'
import {
  ChampionList, Draft, EXCLUSIVE_ITEMS, Guide, ItemList, Kit, Lesson, Matchup, MatchupStats, MY_CHAMPIONS,
  Otp, Pools, Postgame, RuneList, SourceList, SummonerList,
} from '../src/data/schema.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'data')

const args = process.argv.slice(2)
const strict = args.includes('--strict')
const only = args.filter((a) => !a.startsWith('--')).map((a) => resolve(a))

type Problem = { file: string; where: string; message: string }
const errors: Problem[] = []
const warnings: Problem[] = []
const rel = (f: string) => relative(ROOT, f)
const err = (file: string, where: string, message: string) => errors.push({ file: rel(file), where, message })
const warn = (file: string, where: string, message: string) => warnings.push({ file: rel(file), where, message })

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (e) {
    err(file, '', `JSON illisible : ${(e as Error).message}`)
    return undefined
  }
}

function parse<T>(schema: ZodType<T>, file: string): T | undefined {
  const raw = readJson(file)
  if (raw === undefined) return undefined
  const res = schema.safeParse(raw)
  if (!res.success) {
    for (const issue of res.error.issues) err(file, issue.path.join('.'), issue.message)
    return undefined
  }
  return res.data
}

const listJson = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .map((f) => join(dir, f))
    : []
const listDirs = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir).filter((f) => statSync(join(dir, f)).isDirectory()).sort() : []

/** Compare sans tenir compte de la casse, des accents ni des apostrophes typographiques. */
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

// ───────────────────────────── données de jeu ──────────────────────────────

const gameDir = join(DATA, 'game')
const championsFile = join(gameDir, 'champions.json')
const champions = existsSync(championsFile) ? parse(ChampionList, championsFile) : undefined
const championIds = new Set(champions?.champions.map((c) => c.id) ?? [])
if (!champions) warn(championsFile, '', 'liste des champions absente : les ids de champions ne sont pas vérifiés')

const kits = new Map<string, ReturnType<typeof Kit.parse>>()
for (const file of listJson(join(gameDir, 'kits'))) {
  const kit = parse(Kit, file)
  if (!kit) continue
  if (basename(file, '.json') !== kit.id) err(file, 'id', `le fichier doit s'appeler ${kit.id}.json`)
  if (championIds.size && !championIds.has(kit.id)) err(file, 'id', `champion inconnu : ${kit.id}`)
  const keys = kit.spells.map((s) => s.key).join('')
  if (keys !== 'QWER') err(file, 'spells', `les sorts doivent être dans l'ordre Q, W, E, R (reçu ${keys})`)
  for (const s of kit.spells) {
    if (!/^\d+(\.\d+)?(\/\d+(\.\d+)?)*$/.test(s.cooldown)) err(file, `spells.${s.key}.cooldown`, `cooldown inattendu : "${s.cooldown}"`)
  }
  kits.set(kit.id, kit)
}
if (championIds.size) {
  const missing = [...championIds].filter((id) => !kits.has(id))
  if (missing.length) warn(join(gameDir, 'kits'), '', `${missing.length} kit(s) manquant(s) : ${missing.slice(0, 12).join(', ')}${missing.length > 12 ? '…' : ''}`)
}

const optional = <T>(schema: ZodType<T>, file: string, what: string): T | undefined => {
  if (!existsSync(file)) {
    warn(file, '', `${what} absent : les références correspondantes ne sont pas vérifiées`)
    return undefined
  }
  return parse(schema, file)
}

const items = optional(ItemList, join(gameDir, 'items.json'), 'liste des objets')
const itemNames = new Set(items?.items.map((i) => norm(i.name)) ?? [])
const runes = optional(RuneList, join(gameDir, 'runes.json'), 'liste des runes')
const treeNames = new Set(runes?.trees.map((t) => norm(t.name)) ?? [])
const summonerList = optional(SummonerList, join(gameDir, 'summoners.json'), "liste des sorts d'invocateur")
const pools = optional(Pools, join(gameDir, 'pools.json'), 'pools par rôle')
const sourcesFile = join(DATA, 'sources.json')
const sources = existsSync(sourcesFile) ? parse(SourceList, sourcesFile) : undefined
const sourceIds = new Set(sources?.map((s) => s.id) ?? [])
if (sources) {
  const seen = new Set<string>()
  for (const s of sources) {
    if (seen.has(s.id)) err(sourcesFile, s.id, 'id de source en double')
    seen.add(s.id)
  }
}

if (pools && championIds.size) {
  for (const role of ['mid', 'adc', 'support'] as const)
    for (const e of pools[role]) if (!championIds.has(e.id)) err(join(gameDir, 'pools.json'), role, `champion inconnu : ${e.id}`)
}
if (summonerList) {
  const keys = new Set(summonerList.summoners.map((s) => s.key))
  for (const k of ['flash', 'ignite', 'teleport', 'barrier', 'exhaust', 'cleanse', 'heal', 'ghost', 'smite'])
    if (!keys.has(k as never)) err(join(gameDir, 'summoners.json'), '', `sort d'invocateur manquant : ${k}`)
}

const checkChampion = (file: string, where: string, id: string) => {
  if (championIds.size && !championIds.has(id)) err(file, where, `champion inconnu : "${id}" (id Data Dragon attendu)`)
}
const checkItem = (file: string, where: string, name: string) => {
  if (itemNames.size && !itemNames.has(norm(name))) err(file, where, `objet inconnu dans ce patch : "${name}" (nom français officiel attendu, voir data/game/items.json)`)
}
const checkSources = (file: string, ids: string[]) => {
  if (!sources) return
  for (const id of ids) if (!sourceIds.has(id)) err(file, 'sources', `source inconnue : "${id}" (à déclarer dans data/sources.json)`)
}

/**
 * Vérifie les mentions de sorts du type « Charme (E) » : le nom qui précède la touche doit être
 * le nom officiel du sort de l'un des champions concernés. Simple avertissement : la prose peut
 * aussi dire « son ultime (R) ».
 */
function checkSpellMentions(file: string, value: unknown, kitIds: string[]) {
  const available = kitIds.map((id) => kits.get(id)).filter((k) => k !== undefined)
  if (available.length !== kitIds.length) return // kit manquant : on ne peut pas trancher
  const nameFor = (kit: (typeof available)[number], key: string) =>
    key === 'P' ? kit.passive.name : kit.spells.find((sp) => sp.key === key)?.name
  const generic = /(ultime|ulti|passif|sort|dash|contr[oô]le|bouclier|grappin|pi[eè]ge)$/i
  const walk = (v: unknown, where: string) => {
    if (typeof v === 'string') {
      for (const m of v.matchAll(/([^.;:!?()«»"]{2,60}?)\s\(([PQWER])\)/g)) {
        const before = norm(m[1])
        const key = m[2]
        // Un sort à deux formes s'écrit « Forme A | Forme B » dans le kit : chaque forme est acceptée.
        const expected = available
          .map((k) => nameFor(k, key))
          .filter((n): n is string => !!n)
          .flatMap((n) => [n, ...(n.includes(' | ') ? n.split(' | ') : [])])
        // Le motif s'arrête sur « : » et « ! » : relire le texte complet qui précède la touche,
        // pour accepter les noms qui en contiennent (« Ordre : Attaque », « Astro-pong ! »).
        const end = (m.index ?? 0) + m[1].length
        const head = norm(v.slice(Math.max(0, end - 80), end))
        if (expected.some((n) => before.endsWith(norm(n)) || head.endsWith(norm(n)))) continue
        if (generic.test(before)) continue
        warn(file, where, `mention « …${m[1].trim().slice(-28)} (${key}) » : nom officiel attendu pour ${key} : ${expected.map((n) => `« ${n} »`).join(' ou ')}`)
      }
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${where}.${i}`))
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, where ? `${where}.${k}` : k)
  }
  walk(value, '')
}

// ───────────────────────────── guides ──────────────────────────────────────

type GuideT = ReturnType<typeof Guide.parse>
const guides = new Map<string, GuideT>()
const myIds = new Set(MY_CHAMPIONS.map((c) => c.id))
const drafts: string[] = []

for (const file of listJson(join(DATA, 'guides'))) {
  const g = parse(Guide, file)
  if (!g) continue
  guides.set(g.id, g)
  if (basename(file, '.json') !== g.id) err(file, 'id', `le fichier doit s'appeler ${g.id}.json`)
  if (!myIds.has(g.id)) err(file, 'id', `${g.id} ne fait pas partie de MY_CHAMPIONS`)
  const expectedRole = MY_CHAMPIONS.find((c) => c.id === g.id)?.role
  if (expectedRole && expectedRole !== g.role) err(file, 'role', `rôle attendu : ${expectedRole}`)
  if (g.draft) drafts.push(rel(file))

  const unique = (label: string, ids: string[]) => {
    if (new Set(ids).size !== ids.length) err(file, label, 'ids en double')
  }
  unique('runePages', g.runePages.map((r) => r.id))
  unique('starts', g.starts.map((s) => s.id))
  unique('builds', g.builds.map((b) => b.id))

  if (runes) {
    for (const [i, page] of g.runePages.entries()) {
      const at = `runePages.${i}`
      const primary = runes.trees.find((t) => norm(t.name) === norm(page.primaryTree))
      const secondary = runes.trees.find((t) => norm(t.name) === norm(page.secondaryTree))
      if (!primary) err(file, `${at}.primaryTree`, `arbre inconnu : "${page.primaryTree}" (${[...treeNames].join(', ')})`)
      if (!secondary) err(file, `${at}.secondaryTree`, `arbre inconnu : "${page.secondaryTree}"`)
      if (primary && secondary && primary.id === secondary.id) err(file, `${at}.secondaryTree`, "l'arbre secondaire doit être différent du principal")
      if (primary) {
        if (!primary.slots[0].some((r) => norm(r.name) === norm(page.keystone)))
          err(file, `${at}.keystone`, `"${page.keystone}" n'est pas une rune clé de ${primary.name}`)
        page.primary.forEach((name, row) => {
          if (!primary.slots[row + 1].some((r) => norm(r.name) === norm(name)))
            err(file, `${at}.primary.${row}`, `"${name}" n'est pas dans la ligne ${row + 1} de ${primary.name}`)
        })
      }
      if (secondary) {
        const rows = page.secondary.map((name) => secondary.slots.findIndex((slot, i) => i > 0 && slot.some((r) => norm(r.name) === norm(name))))
        rows.forEach((row, k) => {
          if (row < 1) err(file, `${at}.secondary.${k}`, `"${page.secondary[k]}" n'est pas une rune mineure de ${secondary.name}`)
        })
        if (rows[0] > 0 && rows[0] === rows[1]) err(file, `${at}.secondary`, 'les deux runes secondaires doivent venir de lignes différentes')
      }
      page.shards.forEach((name, row) => {
        if (!runes.shards[row].some((s) => norm(s) === norm(name)))
          err(file, `${at}.shards.${row}`, `fragment inconnu pour la ligne ${row + 1} : "${name}" (${runes.shards[row].join(' | ')})`)
      })
    }
  }
  g.starts.forEach((s, i) => s.items.forEach((name, k) => checkItem(file, `starts.${i}.items.${k}`, name)))
  g.builds.forEach((b, i) => {
    checkItem(file, `builds.${i}.boots`, b.boots)
    b.core.forEach((name, k) => checkItem(file, `builds.${i}.core.${k}`, name))
    b.next.forEach((name, k) => checkItem(file, `builds.${i}.next.${k}`, name))
    b.situational.forEach((s, k) => checkItem(file, `builds.${i}.situational.${k}.item`, s.item))
    for (const group of EXCLUSIVE_ITEMS) {
      const both = [...b.core, ...b.next].filter((name) => group.some((g) => norm(g) === norm(name)))
      if (both.length > 1) err(file, `builds.${i}`, `objets interdits ensemble : ${both.join(' et ')}`)
    }
  })
  g.draft_advice.bans.forEach((b, i) => checkChampion(file, `draft_advice.bans.${i}.champion`, b.champion))
  checkSources(file, g.sources)
  checkSpellMentions(file, g, [g.id])
}

for (const group of EXCLUSIVE_ITEMS) for (const name of group) checkItem(join(ROOT, 'src', 'data', 'constants.ts'), 'EXCLUSIVE_ITEMS', name)

// ───────────────────────────── build selon la game ─────────────────────────

let otpCount = 0
for (const file of listJson(join(DATA, 'otp'))) {
  const o = parse(Otp, file)
  if (!o) continue
  otpCount++
  if (basename(file, '.json') !== o.id) err(file, 'id', `le fichier doit s'appeler ${o.id}.json`)
  const guide = guides.get(o.id)
  if (!guide) {
    err(file, 'id', `guide data/guides/${o.id}.json absent ou invalide`)
    continue
  }
  const known = (where: string, what: string, id: string, list: { id: string }[]) => {
    if (!list.some((x) => x.id === id)) err(file, where, `${what} inconnu : "${id}" (${list.map((x) => x.id).join(', ')})`)
  }
  checkSources(file, o.players.map((p) => p.source))
  o.rules.forEach((r, i) => {
    const at = `rules.${i}`
    if ((r.when === undefined) === (r.enemies === undefined)) err(file, at, 'une règle a soit `when`, soit `enemies`')
    r.enemies?.forEach((id) => checkChampion(file, `${at}.enemies`, id))
    r.builds?.forEach((id) => known(`${at}.builds`, 'build', id, guide.builds))
    if (r.build) known(`${at}.build`, 'build', r.build, guide.builds)
    if (r.runes) known(`${at}.runes`, 'page de runes', r.runes, guide.runePages)
    if (r.start) known(`${at}.start`, 'départ', r.start, guide.starts)
    if (r.boots) checkItem(file, `${at}.boots`, r.boots)
    if (r.item) checkItem(file, `${at}.item`, r.item)
    if (r.instead) checkItem(file, `${at}.instead`, r.instead)
    if ((r.item === undefined) !== (r.at === undefined)) err(file, at, '`item` et `at` vont ensemble')
    if (r.instead && !r.item) err(file, at, '`instead` demande un `item`')
    // Une règle explique une seule chose : son texte s'affiche à côté de ce qu'elle change.
    const changes = [r.build ?? r.runes ?? r.start, r.summoner, r.boots, r.item].filter((x) => x !== undefined).length
    if (changes > 1) err(file, at, 'une règle change une seule chose : le plan (build, runes, départ), le sort, les bottes ou un objet')
    if (r.basis === 'otp' && r.sources.length === 0) err(file, `${at}.sources`, 'une règle `otp` cite au moins une source')
    checkSources(file, r.sources)
  })
  if (/—/.test(JSON.stringify(o))) warn(file, '', 'tiret cadratin détecté')
  checkSpellMentions(file, o, [o.id])
}

// ───────────────────────────── matchups ────────────────────────────────────

let matchupCount = 0
const coverage = new Map<string, Set<string>>() // "Katarina/mid" -> ennemis couverts

for (const me of listDirs(join(DATA, 'matchups'))) {
  const dir = join(DATA, 'matchups', me)
  if (!myIds.has(me)) err(dir, '', `dossier inattendu : ${me} ne fait pas partie de MY_CHAMPIONS`)
  const myRole = MY_CHAMPIONS.find((c) => c.id === me)?.role
  const guide = guides.get(me)
  for (const file of listJson(dir)) {
    const m = parse(Matchup, file)
    if (!m) continue
    matchupCount++
    // Nom de fichier : mid -> Ahri.json ; botlane -> adc-Caitlyn.json / support-Leona.json
    const expectedName = m.role === 'mid' ? m.enemy : `${m.role}-${m.enemy}`
    if (basename(file, '.json') !== expectedName) err(file, 'enemy', `le fichier doit s'appeler ${expectedName}.json`)
    if (m.me !== me) err(file, 'me', `"me" doit valoir "${me}" (nom du dossier)`)
    if (m.me === m.enemy) err(file, 'enemy', 'matchup miroir impossible en classé')
    if (myRole === 'mid' && m.role !== 'mid') err(file, 'role', `${me} est mid : role doit valoir "mid"`)
    if (myRole === 'adc' && m.role === 'mid') err(file, 'role', `${me} est ADC : role doit valoir "adc" ou "support"`)
    checkChampion(file, 'enemy', m.enemy)
    if (m.draft) drafts.push(rel(file))

    if (guide) {
      if (!guide.runePages.some((r) => r.id === m.setup.runes)) err(file, 'setup.runes', `page de runes inconnue : "${m.setup.runes}" (guide ${me} : ${guide.runePages.map((r) => r.id).join(', ')})`)
      if (!guide.starts.some((s) => s.id === m.setup.start)) err(file, 'setup.start', `départ inconnu : "${m.setup.start}" (guide ${me} : ${guide.starts.map((s) => s.id).join(', ')})`)
      if (!guide.builds.some((b) => b.id === m.setup.build)) err(file, 'setup.build', `build inconnu : "${m.setup.build}" (guide ${me} : ${guide.builds.map((b) => b.id).join(', ')})`)
    } else {
      warn(file, 'setup', `guide data/guides/${me}.json absent : runes, départ et build non vérifiés`)
    }
    if (m.setup.summoners[0] === m.setup.summoners[1]) err(file, 'setup.summoners', "deux fois le même sort d'invocateur")

    const kit = kits.get(m.enemy)
    if (!kit && championIds.has(m.enemy)) warn(file, 'track', `kit de ${m.enemy} absent : sorts à surveiller non vérifiés`)
    const trackKeys = m.track.map((t) => t.key)
    if (new Set(trackKeys).size !== trackKeys.length) err(file, 'track', 'le même sort est listé deux fois')

    // Garde-fous de rédaction
    const allText = JSON.stringify(m)
    if (/\b(TODO|TBD|XXX|lorem)\b/i.test(allText)) err(file, '', 'texte provisoire détecté (TODO / TBD / lorem)')
    if (/—/.test(allText)) warn(file, '', 'tiret cadratin détecté : préfère une virgule, deux-points ou une phrase courte')
    checkSources(file, m.sources)
    checkSpellMentions(file, m, [m.me, m.enemy])

    const key = `${me}/${m.role}`
    if (!coverage.has(key)) coverage.set(key, new Set())
    coverage.get(key)!.add(m.enemy)
  }
}

// Couverture par rapport aux pools
if (pools) {
  for (const { id, role } of MY_CHAMPIONS) {
    if (!guides.has(id) && !existsSync(join(DATA, 'matchups', id))) continue
    const roles = role === 'mid' ? (['mid'] as const) : (['adc', 'support'] as const)
    for (const r of roles) {
      const have = coverage.get(`${id}/${r}`) ?? new Set()
      const missing = pools[r].map((e) => e.id).filter((e) => !have.has(e) && e !== id)
      if (missing.length) warn(join(DATA, 'matchups', id), r, `${missing.length} fiche(s) manquante(s) vs ${r} : ${missing.slice(0, 15).join(', ')}${missing.length > 15 ? '…' : ''}`)
    }
  }
}

// ───────────────────────────── stats, leçons, draft, après-game ────────────

for (const file of listJson(join(DATA, 'stats'))) {
  const s = parse(MatchupStats, file)
  if (!s) continue
  if (basename(file, '.json') !== s.me) err(file, 'me', `le fichier doit s'appeler ${s.me}.json`)
  s.rows.forEach((r, i) => checkChampion(file, `rows.${i}.enemy`, r.enemy))
  checkSources(file, [s.source])
}

const lessonIds = new Set<string>()
for (const file of listJson(join(DATA, 'learn', 'lessons'))) {
  const l = parse(Lesson, file)
  if (!l) continue
  if (basename(file, '.json') !== l.id) err(file, 'id', `le fichier doit s'appeler ${l.id}.json`)
  if (l.draft) drafts.push(rel(file))
  lessonIds.add(l.id)
  checkSources(file, l.sources)
}

const postgameFile = join(DATA, 'learn', 'postgame.json')
if (existsSync(postgameFile)) {
  const p = parse(Postgame, postgameFile)
  if (p) {
    if (p.draft) drafts.push(rel(postgameFile))
    p.questions.forEach((q, i) =>
      q.answers.forEach((a, k) =>
        a.lessons.forEach((id) => {
          if (!lessonIds.has(id)) err(postgameFile, `questions.${i}.answers.${k}.lessons`, `leçon inconnue : "${id}"`)
        }),
      ),
    )
  }
}

const draftFile = join(DATA, 'learn', 'draft.json')
if (existsSync(draftFile)) {
  const d = parse(Draft, draftFile)
  if (d) {
    if (d.draft) drafts.push(rel(draftFile))
    const traitIds = new Set(d.traits.map((t) => t.id))
    for (const [id, v] of Object.entries(d.mine)) {
      if (!myIds.has(id)) err(draftFile, `mine.${id}`, `${id} ne fait pas partie de MY_CHAMPIONS`)
      for (const x of [...v.goodInto, ...v.badInto]) if (!traitIds.has(x.trait)) err(draftFile, `mine.${id}`, `trait inconnu : "${x.trait}"`)
    }
    for (const [id, traits] of Object.entries(d.champions)) {
      checkChampion(draftFile, `champions.${id}`, id)
      for (const t of traits) if (!traitIds.has(t)) err(draftFile, `champions.${id}`, `trait inconnu : "${t}"`)
    }
    for (const kind of ['magic', 'mixed'] as const) for (const id of d.damage[kind]) checkChampion(draftFile, `damage.${kind}`, id)
    for (const id of d.damage.magic) if (d.damage.mixed.includes(id)) err(draftFile, 'damage', `${id} est dans les deux listes`)
    if (championIds.size) {
      const missing = [...championIds].filter((id) => !(id in d.champions))
      if (missing.length) warn(draftFile, 'champions', `${missing.length} champion(s) sans traits : ${missing.slice(0, 12).join(', ')}${missing.length > 12 ? '…' : ''}`)
    }
  }
}

// ───────────────────────────── rapport ─────────────────────────────────────

if (strict) for (const f of drafts) err(join(ROOT, f), 'draft', 'contenu provisoire (draft: true) à réécrire')
else if (drafts.length) warn(DATA, '', `${drafts.length} contenu(s) provisoire(s) (draft: true)`)

const inScope = (p: Problem) => only.length === 0 || only.some((o) => resolve(ROOT, p.file) === o || resolve(ROOT, p.file).startsWith(o + '/'))
const shownErrors = errors.filter(inScope)
const shownWarnings = warnings.filter(inScope)
const print = (label: string, list: Problem[]) => {
  for (const p of list) console.log(`${label} ${p.file}${p.where ? ` › ${p.where}` : ''} : ${p.message}`)
}
print('⚠︎ ', shownWarnings)
print('✗ ', shownErrors)

const failed = shownErrors.length > 0 || (strict && shownWarnings.length > 0)
console.log(
  `\n${failed ? 'ÉCHEC' : 'OK'} · ${guides.size} guide(s), ${otpCount} fichier(s) OTP, ${matchupCount} fiche(s), ${kits.size} kit(s), ${lessonIds.size} leçon(s)` +
    ` · ${shownErrors.length} erreur(s), ${shownWarnings.length} avertissement(s)${only.length ? ' (filtré)' : ''}`,
)
process.exit(failed ? 1 : 0)
