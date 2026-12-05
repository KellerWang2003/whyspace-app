import {
  Check,
  Globe,
  LogIn as JoinIcon,
  LogOut,
  Plug,
  Plus,
  Settings,
  UserPlus
} from 'lucide-react'
import { toast } from 'sonner'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu'
import { errorText, signOut, type MyInvite } from '@/lib/data'
import { INVITE_ONLY } from '@/lib/invite-only'
import { platform } from '@/lib/platform'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import {
  ACCOUNT_EMAIL,
  MEMBERS,
  MY_INVITES,
  PEOPLE,
  joinWorkspace,
  switchWorkspace
} from '@/lib/workspace'

// Whyspace's own site, which "Home page" opens in the browser.
const HOME_PAGE = 'https://whyspace.app'

// Logging out leaves the page behind too. Whoever signs in next starts on Today, not on a page
// that may not be theirs to see. If logging out doesn't work, a toast says why.
const logOut = (): void =>
  void signOut().then(
    () => navigate('/today'),
    (e) => toast.error(errorText(e))
  )

// Taking an invite opens its workspace on Today.
const join = (invite: MyInvite): void =>
  void joinWorkspace(invite).then((ok) => ok && navigate('/today'))

// The account menu under your photo: the workspace you're in, Settings, Connectors (Settings
// opened on its Connectors section, Keller, Dec 5) and inviting people, then
// your workspaces to switch between, the ones you're invited to and a new one, then the home page
// and logging out. Creating a workspace is closed for now, so "New workspace" says "Coming soon".
// With limited access the workspace says so where its members are counted, and there is no
// "Invite people": only members invite. The overlay has its own window over other apps, set up in
// Settings › Overlay.
export function AccountMenuContent({
  side,
  align
}: {
  side: 'top' | 'right'
  align: 'start' | 'end'
}) {
  const { current, workspaces, setInviteOpen, setWorkspaceOpen } = useStore()
  const members = MEMBERS.filter((id) => !PEOPLE[id]?.limited).length
  return (
    <DropdownMenuContent className="w-72" side={side} align={align}>
      {current && (
        <>
          <DropdownMenuLabel className="flex items-center gap-3 py-2">
            <WorkspaceMark name={current.name} className="size-9 text-base" />
            <div className="grid leading-tight">
              <span className="truncate">{current.name}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {current.limited
                  ? 'Limited access'
                  : `${members} ${members === 1 ? 'member' : 'members'}`}
              </span>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuItem onClick={() => navigate('/settings/profile')}>
            <Settings />
            Settings
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => navigate('/settings/connectors')}>
            <Plug />
            Connectors
          </DropdownMenuItem>
          {!current.limited && (
            <DropdownMenuItem onClick={() => setInviteOpen(true)}>
              <UserPlus />
              Invite people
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
      {MY_INVITES.map((invite) => (
        <DropdownMenuItem key={invite.id} onClick={() => join(invite)}>
          <JoinIcon />
          <span className="truncate">Join {invite.workspace_name}</span>
        </DropdownMenuItem>
      ))}
      <DropdownMenuItem disabled={INVITE_ONLY} onClick={() => setWorkspaceOpen(true)}>
        <Plus />
        New workspace
        {INVITE_ONLY && <span className="ml-auto text-xs">Coming soon</span>}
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
