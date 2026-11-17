import { Globe, LogOut, PictureInPicture2, Settings, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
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
import { ME, PEOPLE } from '@/lib/workspace'

// Whyspace's own site, which "Home page" opens in the browser.
const HOME_PAGE = 'https://whyspace.app'

// Logging out leaves the page behind too. Whoever signs in next starts on Today, not on a page
// that may not be theirs to see. If logging out doesn't work, a toast says why.
const logOut = (): void =>
  void signOut().then(
    () => navigate('/today'),
    (e) => toast.error(errorText(e))
  )

// The account menu under your photo: the workspace, Settings, inviting people, the overlay, the
// home page and logging out. The pilot has one workspace, so there's no switching and no new
// workspace here. The overlay opens as a page until it has its own window that floats over other
// apps.
export function AccountMenuContent({
  side,
  align
}: {
  side: 'top' | 'right'
  align: 'start' | 'end'
}) {
  const { current, setInviteOpen } = useStore()
  const members = Object.keys(PEOPLE).length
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
          <DropdownMenuItem onClick={() => navigate('/overlay')}>
            <PictureInPicture2 />
            Overlay
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      )}
      <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">
        {ME.email}
      </DropdownMenuLabel>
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
