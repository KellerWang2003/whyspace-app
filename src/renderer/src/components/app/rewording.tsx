import { rewording } from '@/lib/rewording'

// A decision's words as they change, in one line (Keller, Dec 8): the old words struck through where they changed,
// "Charge $12 $15 a month" with $12 struck. With `highlight` the new words are highlighted too (Keller, Dec 12), so an
// exception written into its rule reads as the rule with the exception marked in it.
export function Rewording({
  was,
  now,
  highlight
}: {
  was: string
  now: string
  highlight?: boolean
}) {
  return (
    <>
      {rewording(was, now).map((p, i) =>
        p.gone ? (
          // The space after the old words stays out of the line through them.
          <span key={i}>
            <s className="text-muted-foreground">{p.text.trimEnd()}</s>
            {p.text.endsWith(' ') && ' '}
          </span>
        ) : p.added && highlight ? (
          // And out of the highlight on the new ones.
          <span key={i}>
            <mark className="-mx-0.5 rounded-added-mark bg-added-mark px-0.5 text-inherit box-decoration-clone">
              {p.text.trimEnd()}
            </mark>
            {p.text.endsWith(' ') && ' '}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        )
      )}
    </>
  )
}
