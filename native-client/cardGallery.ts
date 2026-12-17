import { collectionDisplayEntries, gameCardArt, relatedFaces } from '../src/data/collection'
import { collectionGalleryImages, unitArtUrl } from '../src/ui/unitArt'
import { displayCardName } from '../src/ui/cardLanguage'
import { choiceArtId } from './battleDetails'

function cardGallery(entry: (typeof collectionDisplayEntries)[number]) {
  const images = collectionGalleryImages(entry)
  const groups = relatedFaces(entry.id)
  const derivedIds = new Set(groups.flatMap(group => group.entries.map(face => face.unitId ?? face.cardId)))
  const pages = images.map(image => ({
    id: image.option ? choiceArtId(image.id) : image.id,
    name: image.name,
    url: image.url,
    kind: image.id === entry.id ? '原画' : image.option || derivedIds.has(image.id) ? '衍生卡绘' : '其他卡绘',
  }))
  const shown = new Set(pages.map(page => page.url))
  for (const [groupIndex, group] of groups.entries()) {
    for (const [faceIndex, face] of group.entries.entries()) {
      const url = (face.unitId && unitArtUrl(face.unitId)) ||
        (face.cardId && gameCardArt(face.cardId)) || face.art
      if (!url || shown.has(url)) continue
      shown.add(url)
      const id = face.unitId ?? face.cardId
      pages.push({ id: id ?? `derived-art-${entry.id}-${groupIndex}-${faceIndex}`,
        name: displayCardName(face.name, id), url, kind: '衍生卡绘' })
    }
  }
  return pages
}

export const originalCardArtwork = Object.fromEntries(collectionDisplayEntries.flatMap(entry =>
  cardGallery(entry).map(page => [page.id, page.url])))

export const cardGalleryPages = (entry: (typeof collectionDisplayEntries)[number]) =>
  cardGallery(entry).map(({ id, name, kind }) => ({ id, name, kind }))
