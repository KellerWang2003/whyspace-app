import type { ReactNode } from 'react'
import { Check, MessageCircle, MoreHorizontal, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Group, Row, Specimen } from './kit'

// Pressed (globals.css, "Pressed"): each thing at rest beside the same thing held down. data-press-demo holds it.
// Small things shrink and go deeper; rows and cards only go deeper.

function Pair({ name, children }: { name: string; children: (pressed: boolean) => ReactNode }) {
  return (
    <Row className="gap-x-6">
      <Specimen name={name}>{children(false)}</Specimen>
      <Specimen name="pressed">{children(true)}</Specimen>
    </Row>
  )
}

const hold = (pressed: boolean) => (pressed ? { 'data-press-demo': '' } : {})

// The main nav's row, as app/main-nav.tsx draws it, on the gray layer.
const NAV_ROW =
  'flex h-(--nav-row-h) w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm outline-none hover:bg-foreground/5 focus-ring aria-[current=page]:bg-background aria-[current=page]:hover:bg-background'

export function PressedSection() {
  return (
    <>
      <Group title="Buttons" note="Shrink and go deeper">
        <div className="flex flex-col gap-8">
          <Pair name="default">
            {(p) => (
              <Button {...hold(p)}>
                <Check />
                Confirm
              </Button>
            )}
          </Pair>
          <Pair name="outline">
            {(p) => (
              <Button variant="outline" {...hold(p)}>
                Talk it over
              </Button>
            )}
          </Pair>
          <Pair name="ghost">
            {(p) => (
              <Button variant="ghost" {...hold(p)}>
                <MessageCircle />
                Open in Bobbin
              </Button>
            )}
          </Pair>
          <Pair name="destructive">
            {(p) => (
              <Button variant="destructive" {...hold(p)}>
                <Trash2 />
                Delete
              </Button>
            )}
          </Pair>
        </div>
      </Group>
      <Group title="Icon buttons">
        <div className="flex flex-col gap-8">
          <Pair name="outline">
            {(p) => (
              <Button variant="outline" size="icon" aria-label="New thread" {...hold(p)}>
                <Plus />
              </Button>
            )}
          </Pair>
          <Pair name="ghost">
            {(p) => (
              <Button variant="ghost" size="icon-sm" aria-label="More" {...hold(p)}>
                <MoreHorizontal />
              </Button>
            )}
          </Pair>
        </div>
      </Group>
      <Group title="Segments">
        <Pair name="toggle group">
          {(p) => (
            <ToggleGroup
              variant="outline"
              size="sm"
              defaultValue={['week']}
              aria-label="Calendar view"
            >
              <ToggleGroupItem value="day" className="px-3" {...hold(p)}>
                Day
              </ToggleGroupItem>
              <ToggleGroupItem value="week" className="px-3">
                Week
              </ToggleGroupItem>
            </ToggleGroup>
          )}
        </Pair>
      </Group>
      <Group title="Choices" note="Go deeper">
        <div className="flex flex-col gap-8">
          <Pair name="checkbox">
            {(p) => (
              <span className="flex items-center gap-3">
                <Checkbox aria-label="Off" {...hold(p)} />
                <Checkbox aria-label="On" defaultChecked {...hold(p)} />
              </span>
            )}
          </Pair>
          <Pair name="switch">
            {(p) => (
              <span className="flex items-center gap-3">
                <Switch aria-label="Off" {...hold(p)} />
                <Switch aria-label="On" defaultChecked {...hold(p)} />
              </span>
            )}
          </Pair>
        </div>
      </Group>
      <Group title="Rows" note="Go deeper, don't shrink">
        <Pair name="nav row">
          {(p) => (
            <div className="flex w-60 flex-col gap-0.5 rounded-xl bg-sidebar p-1.5">
              <button type="button" aria-current="page" className={NAV_ROW} {...hold(p)}>
                Whiskr
              </button>
              <button type="button" className={NAV_ROW} {...hold(p)}>
                Recall
              </button>
            </div>
          )}
        </Pair>
      </Group>
      <Group title="Cards" note="Go deeper, don't shrink">
        <Pair name="tile">
          {(p) => (
            <button
              type="button"
              className="flex w-72 flex-col gap-1 rounded-card-inner bg-muted/70 p-3 text-left outline-none hover:bg-muted focus-ring"
              {...hold(p)}
            >
              <span className="text-sm font-medium">Use one invite per email</span>
              <span className="type-caption text-muted-foreground">Onboarding flow</span>
            </button>
          )}
        </Pair>
      </Group>
    </>
  )
}
