import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { IMAGE_SPECS, iconsToFetch, imageFileName, staleImages, toWebp } from './images.ts'

/** Petite image PNG générée en mémoire (pas de fichier de test à versionner). */
const png = (width: number, height: number, alpha = 1): Promise<Buffer> =>
  sharp({ create: { width, height, channels: 4, background: { r: 200, g: 60, b: 90, alpha } } }).png().toBuffer()

describe('toWebp', () => {
  it('produit du WebP à la taille du type, sans agrandir', async () => {
    const big = await sharp(await toWebp(await png(512, 512), 'runes')).metadata()
    expect(big).toMatchObject({ format: 'webp', width: IMAGE_SPECS.runes.size, height: IMAGE_SPECS.runes.size })

    const champion = await sharp(await toWebp(await png(128, 128), 'champions')).metadata()
    expect(champion).toMatchObject({ format: 'webp', width: 128, height: 128 })

    const small = await sharp(await toWebp(await png(32, 32), 'items')).metadata()
    expect(small).toMatchObject({ format: 'webp', width: 32, height: 32 })
  })

  it('garde les proportions et la transparence', async () => {
    const meta = await sharp(await toWebp(await png(256, 128, 0.5), 'runes')).metadata()
    expect(meta).toMatchObject({ format: 'webp', width: 64, height: 32, hasAlpha: true })
  })

  it('rejette une image illisible ou tronquée', async () => {
    await expect(toWebp(new Uint8Array([1, 2, 3, 4]), 'items')).rejects.toThrow()
    const whole = await png(64, 64)
    await expect(toWebp(whole.subarray(0, whole.length / 2), 'items')).rejects.toThrow()
  })
})

describe('staleImages', () => {
  it('nomme les fichiers en .webp', () => {
    expect(imageFileName('Ahri')).toBe('Ahri.webp')
    expect(imageFileName(3157)).toBe('3157.webp')
  })

  it("liste l'ancien format, les ids disparus et les fichiers temporaires", () => {
    const files = ['3157.webp', '3157.png', '1001.webp', '9999.webp', '1001.webp.123.tmp']
    expect(staleImages(files, [1001, 3157])).toEqual(['1001.webp.123.tmp', '3157.png', '9999.webp'])
    expect(staleImages(['Ahri.webp', 'Ahri.png'], ['Ahri'])).toEqual(['Ahri.png'])
  })
})

describe('iconsToFetch', () => {
  const jobs = [{ id: 'Ahri' }, { id: 'Zed' }, { id: 1001 }]
  const present = (id: string | number) => id !== 'Zed'

  it('ne télécharge que les icônes manquantes quand la version est la même', () => {
    expect(iconsToFetch(jobs, { present, stored: '16.24.1', version: '16.24.1' })).toEqual({ todo: [{ id: 'Zed' }], refresh: false })
  })

  it('retélécharge tout quand la version Data Dragon change', () => {
    expect(iconsToFetch(jobs, { present, stored: '16.24.1', version: '16.25.1' })).toEqual({ todo: jobs, refresh: true })
  })

  it('retélécharge tout sans version connue (première synchro avec ce repère) ou avec --force', () => {
    expect(iconsToFetch(jobs, { present, stored: undefined, version: '16.24.1' }).todo).toEqual(jobs)
    expect(iconsToFetch(jobs, { present, stored: '16.24.1', version: '16.24.1', force: true }).todo).toEqual(jobs)
  })
})
