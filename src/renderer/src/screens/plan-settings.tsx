import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Skeleton } from '@/components/ui/skeleton'
import { PersonAvatar } from '@/components/app/person'
import { Bloom } from '@/components/brand/bloom'
import { errorText, loadCreditsByPerson } from '@/lib/data'
import {
  ME,
  PEOPLE,
  WORKSPACE,
  creditsResetDay,
  refreshCredits,
  useDataVersion,
  type Credits
} from '@/lib/workspace'

// Settings › Plan (Keller, Dec 5): the workspace's plan and its AI credits this month, which the
// whole team shares. One credit is one cent of what Whyspace's AI cost. Everyone sees the plan and
// the meter; only the owner sees who used them, since only the owner reads the usage log. There's
// no billing yet, so nobody changes the plan here: Pro is coming soon, and a pilot workspace has
// no limit.
const PLANS: { value: Credits['plan']; label: string; detail: string }[] = [
  { value: 'pilot', label: 'Pilot', detail: 'No limit while Whyspace is in testing' },
  {
    value: 'free',
    label: 'Free',
    detail: '300 AI credits a month, shared by its owner’s Free workspaces'
  },
  { value: 'pro', label: 'Pro', detail: '600 AI credits a month for each member' }
]

// Credits as people read them: whole ones, and "<1" for a little.
const creditsText = (n: number): string =>
  n > 0 && n < 1 ? '<1' : Math.round(n).toLocaleString('en-US')

// `shown`: credits to show in place of the workspace's, for the Components page.
export function PlanSettings({ shown }: { shown?: Credits }) {
  useDataVersion()
  const credits = shown ?? WORKSPACE.credits
  const owner = !!ME.id && WORKSPACE.ownerId === ME.id
  const [retrying, setRetrying] = useState(false)
  if (!credits)
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-muted-foreground">Your AI credits didn’t load.</p>
        <Button
          variant="outline"
          size="sm"
          disabled={retrying}
          onClick={() => {
            setRetrying(true)
            void refreshCredits().finally(() => setRetrying(false))
          }}
        >
          {retrying ? 'Trying…' : 'Try again'}
        </Button>
      </div>
    )
  const plans = PLANS.filter((p) => p.value !== 'pilot' || credits.plan === 'pilot')
  return (
    <div className="flex flex-col gap-10">
      <RadioGroup value={credits.plan} readOnly aria-label="Plan" className="gap-2">
        {plans.map((p) => (
          <label
            key={p.value}
            htmlFor={`plan-${p.value}`}
            className="flex items-center gap-3 rounded-lg border px-3.5 py-3 has-[[data-checked]]:border-foreground/40 has-[[data-checked]]:bg-muted/40"
          >
            <RadioGroupItem id={`plan-${p.value}`} value={p.value} disabled={p.value === 'pro'} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-medium">{p.label}</span>
              <span className="text-xs leading-relaxed text-muted-foreground">{p.detail}</span>
            </span>
            {p.value === 'pro' && (
              <span className="shrink-0 text-xs text-muted-foreground">Coming soon</span>
            )}
          </label>
        ))}
      </RadioGroup>

      <section aria-labelledby="plan-credits" className="flex flex-col gap-3">
        <h2 id="plan-credits" className="text-sm font-medium">
          AI credits this month
        </h2>
        <div className="flex items-baseline justify-between gap-4 text-sm">
          <span className="tabular-nums">
            {credits.allowance === null
              ? `${creditsText(credits.used)} used`
              : `${creditsText(credits.used)} of ${credits.allowance.toLocaleString('en-US')} used`}
          </span>
          <span className="text-xs text-muted-foreground">
            {credits.allowance === null ? 'No limit' : `Resets ${creditsResetDay(credits)}`}
          </span>
        </div>
        {credits.allowance !== null && (
          <Progress
            aria-label="AI credits used this month"
            value={Math.min(
              100,
              credits.allowance ? (credits.used / credits.allowance) * 100 : 100
            )}
            className="h-1.5 bg-muted *:bg-foreground"
          />
        )}
      </section>

      {owner && <WhoUsedThem />}
    </div>
  )
}

// Who used how many of this month's credits, most first. Only the owner sees it.
function WhoUsedThem() {
  const workspaceId = WORKSPACE.id
  const [rows, setRows] = useState<{ profileId: string | null; used: number }[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(
    () => loadCreditsByPerson(workspaceId).then(setRows, (e) => setError(errorText(e))),
    [workspaceId]
  )
  useEffect(() => void load(), [load])
  return (
    <section aria-labelledby="plan-who" className="flex flex-col gap-3">
      <h2 id="plan-who" className="text-sm font-medium">
        Who used them
      </h2>
      {error ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">Who used them didn’t load. {error}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setError(null)
              void load()
            }}
          >
            Try again
          </Button>
        </div>
      ) : !rows ? (
        <Bloom role="status" aria-label="Loading who used them" className="flex flex-col gap-3">
          {['w-16', 'w-12', 'w-20'].map((w) => (
            <div key={w} className="flex items-center gap-3">
              <Skeleton className="size-7 rounded-full" />
              <Skeleton className={`h-2.5 rounded-full ${w}`} />
            </div>
          ))}
        </Bloom>
      ) : !rows.length ? (
        <p className="text-sm text-muted-foreground">No AI used yet this month.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.profileId ?? 'whyspace'} className="flex items-center gap-3 text-sm">
              {r.profileId ? (
                <PersonAvatar id={r.profileId} className="size-7" />
              ) : (
                <span className="size-7 shrink-0 rounded-full bg-muted" aria-hidden />
              )}
              <span className="min-w-0 flex-1 truncate">
                {r.profileId ? (PEOPLE[r.profileId]?.name ?? 'Someone who left') : 'Whyspace'}
              </span>
              <span className="shrink-0 tabular-nums">{creditsText(r.used)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
