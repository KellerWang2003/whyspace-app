// Finding the words a change goes under (Google Drive files, Keller, Dec 11 2026). Your Bobbin reads a
// file's copy as Markdown and names a passage from it; Google Docs keeps the same words without the
// marks. Both are read the same way here, as the words alone: no Markdown marks, one space between
// words, and curly quotes, dashes and odd spaces taken as their plain kind, so a passage is found
// wherever its words are, whichever way it was written down. Shared by the duet function (which only
// suggests a change when its passage is in the copy exactly once) and the drive function (which finds
// it again in the file itself before changing it).

/** One character as it's compared: its plain kind, or a space for any kind of space. */
export function foldChar(ch: string): string {
  if (/\s/.test(ch) || ch === ' ' || ch === '\u000b' || ch === '​') return ' '
  if ('‘’‚‛′'.includes(ch)) return "'"
  if ('“”„‟″'.includes(ch)) return '"'
  if ('‐‑‒–—―−'.includes(ch)) return '-'
  if (ch === '…') return '...'
  return ch
}

/**
 * Text as it's compared, with where each of its characters came from in the text it was made from:
 * runs of space are one space, and there's none at either end.
 */
export function folded(text: string): { text: string; from: number[] } {
  let out = ''
  const from: number[] = []
  for (let i = 0; i < text.length; i++) {
    const f = foldChar(text[i])
    if (f === ' ') {
      if (out === '' || out.endsWith(' ')) continue
    }
    for (const c of f) {
      out += c
      from.push(i)
    }
  }
  if (out.endsWith(' ')) {
    out = out.slice(0, -1)
    from.pop()
  }
  return { text: out, from }
}

/** The words of a bit of Markdown as they read: no marks, links as their words, one space between words. */
export function wordsOf(markdown: string): string {
  const lines = markdown
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => !/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line))
    .map((line) =>
      line
        .replace(/^\s{0,3}#{1,6}\s+/, '')
        .replace(/^\s*>\s?/, '')
        .replace(/^\s*(?:[-*+]|\d{1,3}[.)])\s+(?:\[[ xX]\]\s+)?/, '')
        .replace(/^\s*\|/, '')
        .replace(/\|\s*$/, '')
        .replace(/\s\|\s/g, ' ')
    )
  return folded(
    lines
      .join('\n')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/`+/g, '')
      .replace(/\*\*|__|~~/g, '')
      .replace(/\*/g, '')
      .replace(/(^|[^\w])_(?=\S)/g, '$1')
      .replace(/(\S)_(?=[^\w]|$)/g, '$1')
      .replace(/\\([\\`*_{}[\]()#+\-.!|>~<"'&$])/g, '$1')
  ).text
}

/** Where a passage's words are in some text, as start and end in the folded text: every place. */
export function placesOf(haystack: string, passage: string): number[] {
  const needle = folded(passage).text
  if (!needle) return []
  const found: number[] = []
  let at = haystack.indexOf(needle)
  while (at !== -1) {
    found.push(at)
    at = haystack.indexOf(needle, at + 1)
  }
  return found
}

/** How many times a passage's words are in a file's copy (its Markdown). */
export function timesInCopy(copy: string, passage: string): number {
  return placesOf(wordsOf(copy), wordsOf(passage)).length
}

/** Text Bobbin wrote for a file, as plain words for it: no Markdown marks, its lines kept. */
export function plainLines(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) =>
      line
        .replace(/^\s{0,3}#{1,6}\s+/, '')
        .replace(/^\s*(?:[-*+•]|\d{1,3}[.)])\s+/, '')
        .replace(/\*\*|__|~~|`/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/\s+$/, '')
    )
    .join('\n')
    .replace(/^\n+|\n+$/g, '')
    .replace(/\n{3,}/g, '\n\n')
}
