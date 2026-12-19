/** Patch d'une fiche ou d'un guide, avec « à revérifier » quand le contenu date d'un patch plus ancien. */
import { INDEX } from '../app/content.ts'
import { isOlderPatch } from '../lib/coach.ts'

export function PatchLabel({ patch, lead = '' }: { patch: string; lead?: string }) {
  const old = isOlderPatch(patch, INDEX.patch)
  return (
    <>
      <span className="num">
        {lead}Patch {patch}
      </span>
      {old && (
        <span className="patchold" title={`Écrit au patch ${patch}, le jeu est au patch ${INDEX.patch} : les chiffres ont pu changer.`}>
          à revérifier
        </span>
      )}
    </>
  )
}
