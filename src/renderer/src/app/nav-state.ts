import { useEffect, useSyncExternalStore } from 'react'
import { useRoute } from '@/lib/router'

// While the Duet tab or Chats shows its list beside the nav, the nav shrinks to its icons (Keller, Nov 21), so the
// list gets the room and the page keeps its width. The sidebar button brings the words back until you leave.
let expanded = false
const listeners = new Set<() => void>()
export function setNavExpanded(next: boolean) {
  expanded = next
  listeners.forEach((l) => l())
}
const useExpanded = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => expanded
  )

// panel: a list sits beside the nav. compact: the nav shows only its icons.
export function useNavLayout() {
  const [first] = useRoute()
  const panel = first === 'duet' || first === 'chats'
  const open = useExpanded()
  return { panel, compact: panel && !open }
}

// Leaving the Duet tab and Chats forgets the choice, so the next visit starts small again. AppShell calls it once.
export function useForgetNavChoice(panel: boolean) {
  useEffect(() => {
    if (!panel) setNavExpanded(false)
  }, [panel])
}
