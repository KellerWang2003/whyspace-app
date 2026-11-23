import { useId, type ReactNode } from 'react'
import type { Artifact } from '@/lib/workspace'
import { cn } from '@/lib/utils'

// What an artifact looks like, drawn from its kind (Keller, Nov 23: realistic previews, not gray boxes). A prototype is
// a website's thumbnail in a browser window, a Figma file its frames on the canvas, a video a paused frame, a sheet its
// grid, a repo its code, an AI output its chat, a doc its page. Pasted text shows itself, on a page whose corners are
// concentric with the card it sits 12px inside (rounded-picture).
// Each drawing is one SVG that fills whatever box it's given and crops to it, so the same picture works on a small
// card and in the artifact's drawer. `accent` is the artifact's thread color (a project color, so it keeps its own
// hue); the rest comes from the theme. `where` is the address a prototype shows in its browser bar.

const W = 240
const H = 150
const INK = 'var(--foreground)'
const SOFT = 'var(--muted-foreground)'
const PAPER = 'var(--color-paper)'
const MUTED = 'var(--muted)'
const LINE = 'var(--border)'

function Drawing({
  label,
  className,
  children
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMin slice"
      className={cn('block size-full', className)}
      style={{ fontFamily: 'var(--font-sans)' }}
    >
      {children}
    </svg>
  )
}

// A line of text, drawn as a rounded bar.
function Bar({
  x,
  y,
  w,
  h = 3,
  fill = SOFT,
  o = 0.35
}: {
  x: number
  y: number
  w: number
  h?: number
  fill?: string
  o?: number
}) {
  return <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={fill} fillOpacity={o} />
}

// A website's first screen: browser bar with its address, a nav, a headline with its button, and the app in a phone.
function Website({ accent, where, name }: { accent: string; where: string; name: string }) {
  const clip = `site-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  return (
    <>
      <clipPath id={clip}>
        <rect x={6} y={6} width={228} height={160} rx={7} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect x={6} y={6} width={228} height={160} fill={PAPER} />
        <rect x={6} y={6} width={228} height={17} fill={MUTED} />
        {[15, 22, 29].map((cx) => (
          <circle key={cx} cx={cx} cy={14.5} r={2} fill={SOFT} fillOpacity={0.35} />
        ))}
        <rect x={60} y={10} width={120} height={9} rx={4.5} fill={PAPER} />
        <text x={120} y={16.7} textAnchor="middle" fontSize={5.4} fill={SOFT}>
          {where || 'example.com'}
        </text>
        <circle cx={20} cy={35} r={4} fill={accent} />
        <text x={28} y={37.3} fontSize={6.4} fontWeight={600} fill={INK}>
          {name.split(' ')[0]}
        </text>
        <Bar x={140} y={33.5} w={14} />
        <Bar x={160} y={33.5} w={14} />
        <Bar x={180} y={33.5} w={12} />
        <rect x={198} y={29.5} width={26} height={11} rx={5.5} fill={INK} />
        <Bar x={20} y={60} w={92} h={8} fill={INK} o={0.85} />
        <Bar x={20} y={72} w={70} h={8} fill={INK} o={0.85} />
        <Bar x={20} y={88} w={96} h={3.5} />
        <Bar x={20} y={95} w={80} h={3.5} />
        <rect x={20} y={106} width={42} height={13} rx={6.5} fill={accent} />
        <rect x={68} y={106} width={36} height={13} rx={6.5} fill="none" stroke={LINE} />
        <rect x={150} y={48} width={64} height={110} rx={10} fill={accent} fillOpacity={0.16} />
        <rect x={160} y={56} width={44} height={96} rx={7} fill={INK} fillOpacity={0.9} />
        <rect x={163} y={60} width={38} height={88} rx={5} fill={PAPER} />
        <rect x={167} y={66} width={30} height={40} rx={4} fill={accent} fillOpacity={0.3} />
        <circle cx={182} cy={86} r={4} fill={accent} />
        <Bar x={167} y={112} w={22} h={3} fill={INK} o={0.6} />
        <Bar x={167} y={118} w={28} h={2.5} />
        <rect x={167} y={130} width={30} height={8} rx={4} fill={INK} fillOpacity={0.85} />
      </g>
      <rect x={6} y={6} width={228} height={160} rx={7} fill="none" stroke={LINE} />
    </>
  )
}

// A Figma file: three screens on the canvas, the middle one selected.
function Frames({ accent }: { accent: string }) {
  const frames = [
    { x: 26, y: 30, label: 'Home' },
    { x: 94, y: 22, label: 'Swipe', selected: true },
    { x: 162, y: 30, label: 'Match' }
  ]
  return (
    <>
      <rect width={W} height={H} fill={MUTED} />
      {frames.map((f, i) => (
        <g key={f.label}>
          <text x={f.x} y={f.y - 4} fontSize={5.2} fill={SOFT}>
            {f.label}
          </text>
          <rect x={f.x} y={f.y} width={52} height={104} rx={3} fill={PAPER} stroke={LINE} />
          <circle cx={f.x + 7} cy={f.y + 7} r={2.2} fill={accent} />
          <Bar x={f.x + 12} y={f.y + 5.6} w={16} h={2.8} fill={INK} o={0.5} />
          <rect
            x={f.x + 5}
            y={f.y + 15}
            width={42}
            height={i === 1 ? 52 : 34}
            rx={3}
            fill={accent}
            fillOpacity={0.22}
          />
          {i === 1 && <circle cx={f.x + 26} cy={f.y + 41} r={5} fill={accent} />}
          {i !== 1 && <circle cx={f.x + 26} cy={f.y + 32} r={7} fill={accent} fillOpacity={0.45} />}
          <Bar x={f.x + 5} y={f.y + (i === 1 ? 73 : 55)} w={30} h={3.4} fill={INK} o={0.75} />
          <Bar x={f.x + 5} y={f.y + (i === 1 ? 80 : 62)} w={38} h={2.6} />
          {i !== 1 && <Bar x={f.x + 5} y={f.y + 68} w={32} h={2.6} />}
          <rect
            x={f.x + 5}
            y={f.y + 90}
            width={42}
            height={8}
            rx={4}
            fill={i === 1 ? accent : INK}
            fillOpacity={i === 1 ? 1 : 0.85}
          />
          {f.selected && (
            <>
              <rect
                x={f.x - 1.5}
                y={f.y - 1.5}
                width={55}
                height={107}
                fill="none"
                stroke={accent}
                strokeWidth={1}
              />
              {[
                [f.x - 1.5, f.y - 1.5],
                [f.x + 53.5, f.y - 1.5],
                [f.x - 1.5, f.y + 105.5],
                [f.x + 53.5, f.y + 105.5]
              ].map(([cx, cy]) => (
                <rect
                  key={`${cx}-${cy}`}
                  x={cx - 2}
                  y={cy - 2}
                  width={4}
                  height={4}
                  fill={PAPER}
                  stroke={accent}
                  strokeWidth={0.8}
                />
              ))}
            </>
          )}
        </g>
      ))}
    </>
  )
}

// A video, paused on a frame, with its timeline.
function Video({ accent }: { accent: string }) {
  return (
    <>
      <rect width={W} height={H} fill={INK} />
      <circle cx={168} cy={52} r={26} fill={accent} fillOpacity={0.85} />
      <path
        d="M0 112 C 40 92, 80 96, 120 108 S 200 120, 240 100 V150 H0 Z"
        fill={PAPER}
        fillOpacity={0.12}
      />
      <path
        d="M0 126 C 60 112, 120 120, 170 128 S 220 132, 240 124 V150 H0 Z"
        fill={PAPER}
        fillOpacity={0.16}
      />
      <circle cx={120} cy={72} r={14} fill={PAPER} fillOpacity={0.94} />
      <path d="M116 65.5 L126 72 L116 78.5 Z" fill={INK} />
      <rect x={14} y={136} width={212} height={2.5} rx={1.25} fill={PAPER} fillOpacity={0.3} />
      <rect x={14} y={136} width={70} height={2.5} rx={1.25} fill={accent} />
      <circle cx={84} cy={137.25} r={3.2} fill={PAPER} />
    </>
  )
}

// A spreadsheet: lettered columns, numbered rows, one column of figures, one cell selected.
function Sheet({ accent }: { accent: string }) {
  const cols = ['A', 'B', 'C', 'D', 'E']
  const colW = [64, 44, 40, 40, 40]
  const xs = colW.reduce<number[]>(
    (all, _w, i) => [...all, (all[i - 1] ?? 14) + (i ? colW[i - 1] : 0)],
    []
  )
  return (
    <>
      <rect width={W} height={H} fill={PAPER} />
      <rect width={W} height={12} fill={MUTED} />
      <rect width={14} height={H} fill={MUTED} />
      {cols.map((c, i) => (
        <text key={c} x={xs[i] + colW[i] / 2} y={8.4} textAnchor="middle" fontSize={5} fill={SOFT}>
          {c}
        </text>
      ))}
      {Array.from({ length: 10 }, (_, r) => (
        <g key={r}>
          <text x={7} y={20.6 + r * 13} textAnchor="middle" fontSize={4.6} fill={SOFT}>
            {r + 1}
          </text>
          <line x1={0} x2={W} y1={25 + r * 13} y2={25 + r * 13} stroke={LINE} />
          {cols.map((c, i) => (
            <Bar
              key={c}
              x={xs[i] + (i === 0 ? 5 : colW[i] - 5 - (14 + ((r * 7 + i * 5) % 12)))}
              y={16.5 + r * 13}
              w={i === 0 ? 30 + ((r * 11) % 20) : 14 + ((r * 7 + i * 5) % 12)}
              h={3}
              fill={r === 0 ? INK : i === 2 ? accent : SOFT}
              o={r === 0 ? 0.6 : i === 2 ? 0.75 : 0.3}
            />
          ))}
        </g>
      ))}
      {xs.map((x) => (
        <line key={x} x1={x} x2={x} y1={0} y2={H} stroke={LINE} />
      ))}
      <rect
        x={xs[2]}
        y={38}
        width={colW[2]}
        height={13}
        fill="none"
        stroke={accent}
        strokeWidth={1.4}
      />
    </>
  )
}

// A repository: its files on the left, code on the right.
function Code({ accent }: { accent: string }) {
  const lines: [number, [number, string, number][]][] = [
    [
      0,
      [
        [18, accent, 0.9],
        [26, INK, 0.55],
        [14, SOFT, 0.4]
      ]
    ],
    [
      0,
      [
        [18, accent, 0.9],
        [34, INK, 0.55]
      ]
    ],
    [0, []],
    [
      0,
      [
        [22, accent, 0.9],
        [30, INK, 0.7],
        [10, SOFT, 0.4]
      ]
    ],
    [
      8,
      [
        [16, SOFT, 0.45],
        [40, INK, 0.55]
      ]
    ],
    [
      8,
      [
        [26, INK, 0.55],
        [18, accent, 0.6]
      ]
    ],
    [
      16,
      [
        [30, SOFT, 0.45],
        [22, INK, 0.55]
      ]
    ],
    [
      8,
      [
        [12, accent, 0.9],
        [28, INK, 0.55]
      ]
    ],
    [0, [[6, INK, 0.55]]],
    [0, []],
    [
      0,
      [
        [22, accent, 0.9],
        [26, INK, 0.7]
      ]
    ]
  ]
  return (
    <>
      <rect width={W} height={H} fill={PAPER} />
      <rect width={58} height={H} fill={MUTED} />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <g key={i}>
          <rect
            x={i > 0 && i < 4 ? 16 : 8}
            y={14 + i * 12}
            width={5}
            height={4}
            rx={1}
            fill={SOFT}
            fillOpacity={0.45}
          />
          <Bar
            x={i > 0 && i < 4 ? 24 : 16}
            y={14.5 + i * 12}
            w={[26, 22, 28, 18, 24, 20][i]}
            h={3}
            fill={i === 2 ? INK : SOFT}
            o={i === 2 ? 0.7 : 0.35}
          />
        </g>
      ))}
      {lines.map(([indent, tokens], i) => {
        let x = 82 + indent
        return (
          <g key={i}>
            <text
              x={74}
              y={17.5 + i * 11.5}
              textAnchor="end"
              fontSize={4.6}
              fill={SOFT}
              fillOpacity={0.7}
            >
              {i + 1}
            </text>
            {tokens.map(([w, fill, o], j) => {
              const bar = <Bar key={j} x={x} y={14.5 + i * 11.5} w={w} h={3.2} fill={fill} o={o} />
              x += w + 4
              return bar
            })}
          </g>
        )
      })}
    </>
  )
}

// An AI tool's answer: your question, its reply, your next question.
function Chat({ accent }: { accent: string }) {
  return (
    <>
      <rect width={W} height={H} fill={PAPER} />
      <rect x={128} y={16} width={96} height={16} rx={8} fill={MUTED} />
      <Bar x={136} y={22.5} w={70} h={3} fill={INK} o={0.45} />
      <circle cx={22} cy={50} r={5} fill={accent} />
      <Bar x={34} y={46} w={150} h={3.4} fill={INK} o={0.6} />
      <Bar x={34} y={54} w={170} h={3.4} fill={INK} o={0.6} />
      <Bar x={34} y={62} w={120} h={3.4} fill={INK} o={0.6} />
      <rect x={34} y={72} width={150} height={30} rx={5} fill={accent} fillOpacity={0.14} />
      <Bar x={42} y={80} w={90} h={3} fill={INK} o={0.5} />
      <Bar x={42} y={88} w={120} h={3} fill={INK} o={0.35} />
      <rect x={150} y={114} width={74} height={16} rx={8} fill={MUTED} />
      <Bar x={158} y={120.5} w={50} h={3} fill={INK} o={0.45} />
    </>
  )
}

// A document: its page, with a heading, a picture and text.
function Page({ accent }: { accent: string }) {
  return (
    <>
      <rect width={W} height={H} fill={MUTED} />
      <rect x={62} y={12} width={116} height={160} rx={3} fill={PAPER} stroke={LINE} />
      <Bar x={74} y={26} w={58} h={6} fill={INK} o={0.8} />
      <Bar x={74} y={40} w={92} h={2.8} />
      <Bar x={74} y={46} w={86} h={2.8} />
      <Bar x={74} y={52} w={64} h={2.8} />
      <rect x={74} y={62} width={92} height={40} rx={3} fill={accent} fillOpacity={0.22} />
      <circle cx={120} cy={82} r={7} fill={accent} fillOpacity={0.6} />
      <Bar x={74} y={110} w={92} h={2.8} />
      <Bar x={74} y={116} w={88} h={2.8} />
      <Bar x={74} y={122} w={70} h={2.8} />
      <Bar x={74} y={128} w={90} h={2.8} />
    </>
  )
}

export function ArtifactPicture({
  artifact: a,
  accent = SOFT,
  className
}: {
  artifact: Artifact & { where?: string }
  accent?: string
  className?: string
}) {
  if (a.content)
    return (
      <article
        className={cn('h-full overflow-y-auto rounded-picture bg-background p-5', className)}
      >
        <h3 className="mb-4 text-sm font-semibold">{a.content.heading}</h3>
        <div className="space-y-3">
          {a.content.paragraphs.map((paragraph, index) => (
            <p key={index} className="text-sm leading-6 text-muted-foreground">
              {paragraph}
            </p>
          ))}
        </div>
      </article>
    )
  const picture = (() => {
    switch (a.kind) {
      case 'Prototype':
        return <Website accent={accent} where={a.where ?? ''} name={a.name} />
      case 'Figma':
        return <Frames accent={accent} />
      case 'Video':
        return <Video accent={accent} />
      case 'Sheet':
        return <Sheet accent={accent} />
      case 'Repo':
        return <Code accent={accent} />
      case 'AI output':
        return <Chat accent={accent} />
      default:
        return <Page accent={accent} />
    }
  })()
  return (
    <Drawing label={a.name} className={cn('overflow-hidden rounded-picture', className)}>
      {picture}
    </Drawing>
  )
}
