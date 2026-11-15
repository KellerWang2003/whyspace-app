import { MARK_WORD, type Mark } from '../lib/marks'

// A decision's mark and its word, drawn like the prototype's high-fi marks on a 16px grid:
// confirmed is filled Forest, a guess or an open question is a ring, a clash is a rose triangle.
export default function DecisionMark({ mark }: { mark: Mark }): React.JSX.Element {
  return (
    <span className="mark-badge t-caption" data-mark={mark}>
      <svg className="mark" viewBox="0 0 16 16" aria-hidden="true">
        {mark === 'clash' ? (
          <path className="mark-clash" d="M8 3.95 L12.2 11.35 H3.8 Z" strokeWidth={2.2} />
        ) : mark === 'confirmed' ? (
          <circle className="mark-confirmed" cx={8} cy={8} r={5} />
        ) : (
          <circle className="mark-ring" cx={8} cy={8} r={4.45} strokeWidth={1.1} />
        )}
      </svg>
      {MARK_WORD[mark]}
    </span>
  )
}
