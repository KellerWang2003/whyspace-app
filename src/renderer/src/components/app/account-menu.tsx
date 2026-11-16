import { Check, Globe, Hand, LogOut, Plus, Settings, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { CountBadge } from '@/components/app/count-badge'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu'
import { errorText, signOut } from '@/lib/data'
import { platform } from '@/lib/platform'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { ACCOUNT_EMAIL, ASKS, MEMBERS, switchWorkspace } from '@/lib/workspace'

// Whyspace's own site, which "Home page" opens in the browser.
const HOME_PAGE = 'https://whyspace.app'

// Logging out leaves the page behind too. Whoever signs in next starts on Today, not on a page
// that may not be theirs to see. If logging out doesn't work, a toast says why.
const logOut = (): void =>
  void signOut().then(
    () => navigate('/today'),
    (e) => toast.error(errorText(e))
  )

// The account menu under your photo: the workspace you're in, Settings and inviting people, then
// your workspaces to switch between and a new one, then the home page and logging out. When people
// asked to join with the join link, the owner sees how many, and it opens Members to answer them.
export function AccountMenuContent({
  side,
  align
}: {
  side: 'top' | 'right'
  align: 'start' | 'end'
}) {
  const { current, workspaces, setInviteOpen, setWorkspaceOpen } = useStore()
  const members = MEMBERS.length
  return (
    <DropdownMenuContent className="w-72" side={side} align={align}>
      {current && (
        <>
          <DropdownMenuLabel className="flex items-center gap-3 py-2">
            <WorkspaceMark name={current.name} className="size-9 text-base" />
            <div className="grid leading-tight">
              <span className="truncate">{current.name}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {members} {members === 1 ? 'member' : 'members'}
              </span>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuItem onClick={() => navigate('/settings/profile')}>
            <Settings />
            Settings
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setInviteOpen(true)}>
            <UserPlus />
            Invite people
          </DropdownMenuItem>
          {ASKS.length > 0 && (
            <DropdownMenuItem onClick={() => navigate('/settings/members')}>
              <Hand />
              Asked to join
              <CountBadge n={ASKS.length} className="ml-auto" />
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
        </>
      )}
      <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">
        {ACCOUNT_EMAIL}
      </DropdownMenuLabel>
      {workspaces.map((w) => (
        <DropdownMenuItem
          key={w.id}
          onClick={() => {
            if (w.id === current?.id) return
            switchWorkspace(w.id)
            navigate('/projects')
          }}
        >
          <WorkspaceMark name={w.name} className="size-5 text-[10px]" />
          <span className="truncate">{w.name}</span>
          {w.id === current?.id && <Check className="ml-auto" />}
        </DropdownMenuItem>
      ))}
      <DropdownMenuItem onClick={() => setWorkspaceOpen('create')}>
        <Plus />
        New workspace
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={() => platform.openExternal(HOME_PAGE)}>
        <Globe />
        Home page
      </DropdownMenuItem>
      <DropdownMenuItem onClick={logOut}>
        <LogOut />
        Log out
      </DropdownMenuItem>
    </DropdownMenuContent>
  )
}

export function WorkspaceMark({ name, className }: { name?: string; className?: string }) {
  return (
    <div
      className={cn(
        'flex aspect-square shrink-0 items-center justify-center rounded-md bg-sidebar-primary font-semibold text-sidebar-primary-foreground',
        className
      )}
    >
      {name?.[0] ?? '?'}
    </div>
  )
}
