import { useState, type ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import { WhyspaceIcon, WhyspaceLockup, WhyspaceMark, WhyspaceRunOn } from '@/components/brand/logo'
import { LoadingRibbon, ThinkingLoop } from '@/components/brand/ribbons'
import { SpotArt } from '@/components/brand/spot-art'
import { ILLO, ILLO_COLORS, ILLO_RULES, Illo, type IlloName } from '@/components/brand/illo/pieces'
import { INK } from '@/components/brand/illo/kit'
import { WelcomeBadge, WelcomeLine } from '@/components/brand/welcome-art'
import { Input } from '@/components/ui/input'
import { Group, Row, Specimen } from './kit'

/* ---------- Logo ---------- */

// The painted w (Dec 3 2026), from components/brand/logo.tsx, the one component every place in the
// app draws it with.

const USES: [string, string][] = [
  ['Rail and overlays', 'the bare mark in forest'],
  ['Among other apps', 'the app icon tile'],
  ['Sign-in and brand pages', 'the stacked lockup, app icon over the name'],
  ['Launch', 'the pen writes the w']
]

// The appear at 0.32s steps of its 1.6s, for the stills row.
const STILLS = [0.2, 0.4, 0.6, 0.8, 1]

export function LogoSection() {
  // Replay remounts the marks so they start over together.
  const [run, setRun] = useState(0)
  return (
    <>
      <Group title="Mark" note="The painted w">
        <Row className="items-center">
          <Specimen name="96px">
            <WhyspaceMark className="w-24" />
          </Specimen>
          <Specimen name="48px">
            <WhyspaceMark className="w-12" />
          </Specimen>
          <Specimen name="22px · rail">
            <WhyspaceMark className="w-5.5" />
          </Specimen>
        </Row>
      </Group>
      <Group title="App icon" note="Dock, Slack, connectors">
        <Row className="items-end">
          <Specimen name="92px">
            <WhyspaceIcon className="size-23" />
          </Specimen>
          <Specimen name="34px">
            <WhyspaceIcon className="size-8.5" />
          </Specimen>
          <Specimen name="16px">
            <WhyspaceIcon className="size-4" />
          </Specimen>
        </Row>
      </Group>
      <Group title="Lockup" note="App icon and name. Stacked is the main one">
        <Row className="items-end">
          <Specimen name="Stacked">
            <WhyspaceLockup className="w-42.5" />
          </Specimen>
          <Specimen name="Beside the name">
            <WhyspaceLockup variant="beside" className="w-45" />
          </Specimen>
        </Row>
      </Group>
      <Group title="Motion" note="Write, hold, unwrite">
        <Row className="items-end">
          <Specimen name="Mark">
            <WhyspaceMark key={`m${run}`} appear loop className="w-24" />
          </Specimen>
          <Specimen name="App icon">
            <WhyspaceIcon key={`i${run}`} appear loop className="size-23" />
          </Specimen>
          <Specimen name="Run-on">
            <WhyspaceRunOn key={`r${run}`} className="w-75" />
          </Specimen>
          <button
            type="button"
            onClick={() => setRun((r) => r + 1)}
            className="flex items-center gap-1.5 self-center type-caption text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3.5" />
            Replay
          </button>
        </Row>
      </Group>
      <Group title="Stills" note="The appear, every 0.32s">
        <Row className="items-end gap-x-8">
          {STILLS.map((k) => (
            <Specimen key={k} name={`${(k * 1.6).toFixed(2)}s`}>
              <WhyspaceMark still={k} title={null} className="w-20" />
            </Specimen>
          ))}
        </Row>
      </Group>
      <Group title="Where it goes">
        <ul className="flex flex-col gap-1.5 type-body">
          {USES.map(([where, what]) => (
            <li key={where}>
              {where}: {what}.
            </li>
          ))}
        </ul>
      </Group>
    </>
  )
}

/* ---------- Illustrations ---------- */

// The set from components/brand/illo/pieces.tsx, grouped by the moment they belong to, each in a tile
// of one size so the set reads as one family.

function Tile({ label, where, children }: { label: string; where: string; children: ReactNode }) {
  return (
    <figure className="flex min-w-0 flex-col gap-2.5">
      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl bg-background p-5 ring-1 ring-foreground/7">
        {children}
      </div>
      <figcaption className="flex flex-col gap-0.5">
        <span className="type-label">{label}</span>
        <span className="type-caption text-muted-foreground">{where}</span>
      </figcaption>
    </figure>
  )
}

function Grid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-3">{children}</div>
}

function Piece({ name }: { name: IlloName }) {
  return (
    <Tile label={ILLO[name].label} where={ILLO[name].where}>
      <Illo name={name} motion="loop" className="h-full w-full" />
    </Tile>
  )
}

// The art panel beside the ways in (components/brand/welcome-art.tsx), at the panel's shape.
function Panel({ label, where, children }: { label: string; where: string; children: ReactNode }) {
  return (
    <figure className="flex min-w-0 flex-col gap-2.5">
      <div
        className="relative aspect-4/5 overflow-hidden rounded-2xl"
        style={{ background: INK.wash.leaf }}
      >
        {children}
      </div>
      <figcaption className="flex flex-col gap-0.5">
        <span className="type-label">{label}</span>
        <span className="type-caption text-muted-foreground">{where}</span>
      </figcaption>
    </figure>
  )
}

function WelcomePanels() {
  // Replay remounts both so they start over together.
  const [run, setRun] = useState(0)
  const [name, setName] = useState('')
  return (
    <Group title="Beside the ways in">
      <div className="flex max-w-2xl flex-col gap-4">
        <div className="grid grid-cols-2 gap-4">
          <Panel label="Welcome back" where="Sign in, reset password">
            <WelcomeLine key={`l${run}`} />
          </Panel>
          <Panel label="Welcome" where="Create your account, join">
            <WelcomeBadge key={`b${run}`} name={name} />
          </Panel>
        </div>
        <div className="flex items-center gap-4">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="A name for the badge"
            aria-label="A name for the badge"
            className="h-10 max-w-64"
          />
          <button
            type="button"
            onClick={() => setRun((r) => r + 1)}
            className="flex items-center gap-1.5 type-caption text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3.5" />
            Replay
          </button>
        </div>
      </div>
    </Group>
  )
}

// The moments, in the order someone meets them.
const MOMENTS: { title: string; pieces: (IlloName | 'invite')[] }[] = [
  {
    title: 'First steps',
    pieces: ['create-workspace', 'join', 'meet-duet', 'connect-tools', 'invite']
  },
  {
    title: 'Empty pages',
    pieces: [
      'nothing-today',
      'caught-up',
      'no-chats',
      'first-project',
      'no-projects',
      'new-project'
    ]
  },
  { title: 'Something’s wrong', pieces: ['went-wrong', 'no-access', 'lost-connection'] }
]

export function IllustrationsSection() {
  return (
    <>
      <Group title="Rules">
        <ul className="flex max-w-xl flex-col gap-1.5 text-sm">
          {ILLO_RULES.map((r) => (
            <li key={r} className="flex gap-2">
              <span className="text-muted-foreground">–</span>
              <span>{r}</span>
            </li>
          ))}
        </ul>
      </Group>
      <Group title="Color" note="One meaning per color">
        <Row>
          {ILLO_COLORS.map((c) => (
            <Specimen key={c.name} name={c.name} note={c.use}>
              <span className="block size-12 rounded-xl" style={{ background: c.hex }} />
            </Specimen>
          ))}
        </Row>
      </Group>
      <WelcomePanels />
      {MOMENTS.map((m) => (
        <Group key={m.title} title={m.title}>
          <Grid>
            {m.pieces.map((n) =>
              n === 'invite' ? (
                <Tile key={n} label="Invite people" where="Invite dialog">
                  <SpotArt name="invite" className="h-full w-full object-contain" />
                </Tile>
              ) : (
                <Piece key={n} name={n} />
              )
            )}
          </Grid>
        </Group>
      ))}
      <Group title="Waiting">
        <Grid>
          <Tile label="Loading" where="The overlay and the allow page">
            <LoadingRibbon className="w-full" />
          </Tile>
          <Tile label="Bobbin is working" where="While your Bobbin thinks">
            <ThinkingLoop className="h-16 w-32" />
          </Tile>
        </Grid>
      </Group>
    </>
  )
}
