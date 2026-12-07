import { useState } from 'react'
import { ToolLogo } from '@/components/app/tool-logo'
import { Pair } from '@/components/app/tool-pair'
import { Button } from '@/components/ui/button'
import { GranolaDialog } from '@/app/granola-connector'
import type { MeetingCard } from '@/app/granola-model'
import { NeedsFocus } from '@/app/needs-focus'
import { useNeedsItems, useNeedsQueue } from '@/app/needs-model'
import type { Row as NeedsRow } from '@/app/today-model'
import { MY_PROJECTS } from '@/lib/workspace'
import { threadsNow } from '@/app/threads'
import { Group, Row, Specimen } from './kit'

// Granola (Keller, Dec 7): its mark, Connect, and From your meetings, the card Today's Needs you shows
// for each meeting your Bobbin read. The meetings here are made up; nothing is logged from them.

const nothing = () => undefined

export function GranolaSection() {
  const [open, setOpen] = useState(false)
  const [waiting, setWaiting] = useState(false)
  return (
    <>
      <Group title="Granola" note="Settings › Connectors, under GitHub">
        <Row>
          <Specimen name="ToolLogo" className="gap-4">
            <ToolLogo tool="Granola" className="size-5" />
          </Specimen>
          <Specimen name="Pair">
            <Pair name="Granola" />
          </Specimen>
          <Specimen name="GranolaDialog" note="Before it connects">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setWaiting(false)
                setOpen(true)
              }}
            >
              Connect Granola
            </Button>
          </Specimen>
          <Specimen name="GranolaDialog" note="Desktop app, waiting on the browser">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setWaiting(true)
                setOpen(true)
              }}
            >
              Connect Granola
            </Button>
          </Specimen>
        </Row>
      </Group>
      <GranolaDialog open={open} waiting={waiting} onSignIn={nothing} onOpenChange={setOpen} />
      <Group title="From your meetings" note="One card per meeting, only for you">
        <MeetingCards />
      </Group>
    </>
  )
}

function sample(n: number): MeetingCard | null {
  const p = MY_PROJECTS[0]
  if (!p) return null
  const threads = threadsNow(p.id)
  const at = new Date()
  at.setHours(10, 0, 0, 0)
  const asks = [
    {
      title: 'Use the round logo on the app icon',
      why: 'It reads better at small sizes.',
      part: threads[0]?.part
    },
    { title: 'Ship the paw tap before the swipe', why: '', part: threads[1]?.part },
    { title: 'Test the end card with five owners', why: '', project: false }
  ].slice(0, n)
  return {
    id: `not_sample_${n}`,
    title: 'Brand review',
    at: at.toISOString(),
    people: ['Ana Ruiz', 'Kelly Moss', 'Trevor Lin'],
    asks: asks.map((a, i) => ({
      id: `sample-${n}-${i}`,
      meeting: `not_sample_${n}`,
      title: a.title,
      why: a.why,
      ...(a.project !== false && { project: p.id, part: a.part })
    }))
  }
}

function MeetingCards() {
  const three = sample(3)
  const one = sample(1)
  if (!three || !one)
    return <p className="type-caption text-muted-foreground">Needs a project you’re in.</p>
  return (
    <div className="flex max-w-3xl flex-col gap-10">
      <Specimen
        name="NeedsFocus"
        note="Three decisions, one with no project yet"
        className="block w-full"
      >
        <MeetingCardSpecimen card={three} />
      </Specimen>
      <Specimen name="NeedsFocus" note="One decision" className="block w-full">
        <MeetingCardSpecimen card={one} />
      </Specimen>
    </div>
  )
}

function MeetingCardSpecimen({ card }: { card: MeetingCard }) {
  const row: NeedsRow = {
    kind: 'meeting',
    id: `m-${card.id}`,
    project: card.asks[0].project ?? '',
    meeting: card
  }
  const queue = useNeedsQueue(useNeedsItems([row]))
  return <NeedsFocus queue={queue} onOpen={nothing} />
}
