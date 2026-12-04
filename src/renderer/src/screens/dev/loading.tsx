import { useEffect, useState, type ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Bloom, BloomImage, PaintedWash } from '@/components/brand/bloom'
import { ThinkingLoop } from '@/components/brand/ribbons'
import { OpeningSkeleton, ChatList } from '@/app/opening-skeleton'
import { Group } from './kit'

/* Loading, painted (Keller, Dec 2): whole pages and the parts that wait show a watercolor skeleton
   (components/brand/bloom.tsx); pictures develop through a bloom; small spots keep the thread loop. */

const PAGES: { label: string; route: string[] }[] = [
  { label: 'Home', route: ['p', 'x', 'home'] },
  { label: 'Today', route: ['today'] },
  { label: 'All projects', route: ['projects'] },
  { label: 'Chats', route: ['chats'] }
]

// A painted picture to develop, as if it had just arrived.
const PICTURE = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 88"><rect width="240" height="88" fill="#FFF3D1"/><path d="M-10 62 C40 20 90 70 130 50 S210 20 260 44" stroke="#F3C14D" stroke-width="26" fill="none"/><path d="M-10 38 C50 70 110 30 170 56 S230 30 260 34" stroke="#8DB7D9" stroke-width="10" fill="none"/></svg>'
)}`

function Replay({ onReplay, children }: { onReplay: () => void; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3">
      {children}
      <Button size="sm" variant="ghost" onClick={onReplay}>
        <RotateCcw />
        Play again
      </Button>
    </div>
  )
}

// The whole window, as it opens: the painted skeleton for a few seconds, then it lifts.
function Opening({ route, onDone }: { route: string[]; onDone: () => void }) {
  const [lifting, setLifting] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setLifting(true), 3200)
    return () => clearTimeout(t)
  }, [])
  return (
    <div
      className={
        lifting ? 'bloom-lift pointer-events-none fixed inset-0 z-50' : 'fixed inset-0 z-50'
      }
      onAnimationEnd={(e) => e.target === e.currentTarget && onDone()}
    >
      <OpeningSkeleton route={route} />
    </div>
  )
}

export function LoadingSection() {
  const [page, setPage] = useState<string[] | null>(null)
  const [n, setN] = useState(0)
  const again = () => setN(n + 1)
  return (
    <>
      <Group title="Opening Whyspace" note="The page you're opening, the same for every project">
        <div className="flex flex-wrap gap-2">
          {PAGES.map((p) => (
            <Button key={p.label} size="sm" variant="outline" onClick={() => setPage(p.route)}>
              {p.label}
            </Button>
          ))}
        </div>
        {page && <Opening route={page} onDone={() => setPage(null)} />}
      </Group>
      <Group title="Part of a page" note="A doc, a list of chats">
        <Replay onReplay={again}>
          <div className="grid w-full max-w-3xl gap-6 sm:grid-cols-2">
            <Bloom key={`doc${n}`} className="flex flex-col gap-3 rounded-card bg-paper p-6">
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-11/12" />
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="mt-3 h-4 w-1/3" />
              <Skeleton className="h-3.5 w-10/12" />
            </Bloom>
            <Bloom key={`chats${n}`} className="rounded-card bg-paper p-2">
              <ChatList rows={4} />
            </Bloom>
          </div>
        </Replay>
      </Group>
      <Group title="Your Bobbin writing" note="Context docs, Latest updates">
        <Replay onReplay={again}>
          <Bloom key={`write${n}`} mode="write" className="flex w-full max-w-2xl flex-col gap-3">
            <Skeleton className="h-3.5 w-full rounded-full" />
            <Skeleton className="h-3.5 w-full rounded-full" />
            <Skeleton className="h-3.5 w-3/5 rounded-full" />
          </Bloom>
        </Replay>
      </Group>
      <Group title="Pictures" note="Covers, photos, pictures in docs">
        <Replay onReplay={again}>
          <div className="flex flex-wrap items-end gap-6">
            <figure className="flex flex-col gap-2">
              <PaintedWash className="h-28 w-64 rounded-xl" />
              <figcaption className="type-caption text-muted-foreground">Waiting</figcaption>
            </figure>
            <figure className="flex flex-col gap-2">
              <BloomImage
                key={n}
                src={`${PICTURE}#${n}`}
                alt="A cover"
                className="h-28 w-64 rounded-xl"
              />
              <figcaption className="type-caption text-muted-foreground">Arrived</figcaption>
            </figure>
          </div>
        </Replay>
      </Group>
      <Group title="Small spots" note="Buttons, toasts, your Bobbin thinking">
        <div className="flex flex-wrap items-center gap-3">
          <Button>
            <ThinkingLoop color="currentColor" className="-my-1 h-4 w-7 shrink-0" />
            Allow
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => toast.loading('Saving', { duration: 3000 })}
          >
            Show a toast
          </Button>
        </div>
      </Group>
    </>
  )
}
