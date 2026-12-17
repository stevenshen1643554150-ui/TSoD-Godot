export type CardTextLink = { start: number; end: number; targetId: string }
export type CardTextBody = { text: string; links?: CardTextLink[] }
export type CardTextEntry = { englishName?: string; zh?: CardTextBody; en?: CardTextBody }
export type CardTextOverrides = Record<string, CardTextEntry>
export type CardTextSnapshot = { revision: string | null; entries: CardTextOverrides }

export function updateCardTextBody(body: CardTextBody, text: string): CardTextBody {
  if (text === body.text) return body
  let start = 0
  while (start < Math.min(body.text.length, text.length) && body.text[start] === text[start]) start++
  let end = body.text.length, nextEnd = text.length
  while (end > start && nextEnd > start && body.text[end - 1] === text[nextEnd - 1]) { end--; nextEnd-- }
  const delta = nextEnd - end
  const links = (body.links ?? []).flatMap(link => link.end <= start ? [link] : link.start >= end
    ? [{ ...link, start: link.start + delta, end: link.end + delta }] : [])
  return { text, links }
}
