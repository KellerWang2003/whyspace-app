// How a decision's words changed, word by word (Keller, Dec 8), for components/app/rewording.tsx.

// A word as the two are matched: without the punctuation it ends with, so "button" and "button," are the same word
// and only what's really new stands out.
const wordOf = (w: string): string => w.replace(/[.,;:!?…]+$/u, '') || w

/** The words of `was` and `now` in order, each part kept, gone (only in `was`) or added (only in `now`), with the
 * spaces between them; a word that changed reads as the old one, then the new one. A kept word reads as it is in
 * `now`. */
export function rewording(
  was: string,
  now: string
): { text: string; gone?: boolean; added?: boolean }[] {
  const a = was.split(/\s+/).filter(Boolean)
  const b = now.split(/\s+/).filter(Boolean)
  const same = (i: number, j: number) => wordOf(a[i]) === wordOf(b[j])
  // The longest run of words they share, from the end, so walking from the start picks it up.
  const run: number[][] = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      run[i][j] = same(i, j) ? run[i + 1][j + 1] + 1 : Math.max(run[i + 1][j], run[i][j + 1])
  const words: { text: string; gone?: boolean; added?: boolean }[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(i, j)) {
      words.push({ text: b[j] })
      i++
      j++
    } else if (i < a.length && (j >= b.length || run[i + 1][j] >= run[i][j + 1])) {
      words.push({ text: a[i], gone: true })
      i++
    } else {
      words.push({ text: b[j], added: true })
      j++
    }
  }
  // One part per run, with the space after each word but the last.
  const kind = (w: { gone?: boolean; added?: boolean }) =>
    w.gone ? 'gone' : w.added ? 'added' : 'kept'
  const parts: { text: string; gone?: boolean; added?: boolean }[] = []
  words.forEach((w, k) => {
    const text = k < words.length - 1 ? `${w.text} ` : w.text
    const last = parts[parts.length - 1]
    if (last && kind(last) === kind(w)) last.text += text
    else parts.push({ ...w, text })
  })
  return parts
}
