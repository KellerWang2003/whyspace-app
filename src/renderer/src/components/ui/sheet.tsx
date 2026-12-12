'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import { AppWindowIcon, PanelRightIcon, XIcon } from 'lucide-react'
import { Dialog as SheetPrimitive } from '@base-ui/react/dialog'
import { ResizeHandle } from '@/components/app/resize-handle'
import { usePanelWidth } from '@/lib/use-panel-width'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

// A sheet can open over another, like a decision window over the AI tools panel. Escape closes only the
// one on top. Focus inside it already keeps Escape there, but focus can land on the page itself (a
// button that saves is disabled while it saves), and then every open sheet hears the key.
const openSheets: object[] = []
const usedKeys = new WeakSet<Event>()

function Sheet({ open, onOpenChange, ...props }: SheetPrimitive.Root.Props) {
  const [me] = React.useState(() => ({}))
  React.useEffect(() => {
    if (!open) return
    openSheets.push(me)
    return () => {
      const i = openSheets.lastIndexOf(me)
      if (i >= 0) openSheets.splice(i, 1)
    }
  }, [open, me])
  return (
    <SheetPrimitive.Root
      data-slot="sheet"
      open={open}
      onOpenChange={(next, details) => {
        if (!next && details.reason === 'escape-key') {
          const key = details.event
          const top = openSheets.at(-1)
          if (usedKeys.has(key) || (top && top !== me)) {
            details.cancel()
            return
          }
          usedKeys.add(key)
        }
        onOpenChange?.(next, details)
      }}
      {...props}
    />
  )
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({ ...props }: SheetPrimitive.Portal.Props) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

// Like DialogOverlay: the dim holds its faded-out end while the sheet finishes sliding away. A drawer that opens as an
// overlay takes the dialogs' lighter dim (globals.css, data-look), and eases between the two when it switches.
function SheetOverlay({ className, ...props }: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      data-slot="sheet-overlay"
      className={cn(
        'fixed inset-0 z-50 bg-black/50 transition-colors data-closed:animate-out data-closed:fade-out-0 data-closed:fill-mode-forwards data-open:animate-in data-open:fade-in-0',
        className
      )}
      {...props}
    />
  )
}

// Where the page beside the nav is (components/app/app-shell.tsx), while something covers it, kept up as the window or
// the nav changes size.
function usePageRect(active: boolean) {
  const [rect, setRect] = React.useState<DOMRect>()
  React.useLayoutEffect(() => {
    if (!active) return
    const page = document.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')
    if (!page) return
    const measure = () => setRect(page.getBoundingClientRect())
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(page)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [active])
  return active ? rect : undefined
}

/** How a drawer opens: from the side, or as an overlay in the middle of the window, like Notion's side and center peek. */
export type SheetLook = 'drawer' | 'overlay'

const SheetLookContext = React.createContext<SheetLook>('drawer')
const SetSheetLookContext = React.createContext<(look: SheetLook) => void>(() => {})

/** Whether the drawer around you is open as a drawer or as an overlay. */
function useSheetLook() {
  return React.useContext(SheetLookContext)
}

/** Turns the drawer around you into an overlay or back, as its corner button does, like an artifact's Open. */
function useSetSheetLook() {
  return React.useContext(SetSheetLookContext)
}

const LOOK_PREFIX = 'whyspace.drawer-look.'

function useRememberedLook(key: string | undefined, initial: SheetLook) {
  const [look, setLookState] = React.useState<SheetLook>(() => {
    if (!key) return initial
    try {
      const v = localStorage.getItem(LOOK_PREFIX + key)
      return v === 'drawer' || v === 'overlay' ? v : initial
    } catch {
      return initial
    }
  })
  const setLook = (l: SheetLook) => {
    setLookState(l)
    if (key)
      try {
        localStorage.setItem(LOOK_PREFIX + key, l)
      } catch {
        /* storage blocked: it still switches for now */
      }
  }
  return [look, setLook] as const
}

// Switching between drawer and overlay fades the sheet out where it is and back in where it lands, so nothing slides
// or grows across the window on the way. The sheet has no CSS transitions of its own (transition-none): its open and
// close durations would otherwise slide its place and size from one look to the other.
const FADE_OUT = { duration: 120, easing: 'ease-in' }
const FADE_IN = { duration: 180, easing: 'ease-out' }

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
}

// The buttons in a drawer's top corner, the same size and inset as Settings' close button.
const CORNER_BUTTON =
  'flex size-8 items-center justify-center rounded-settings-close text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-ring data-popup-open:bg-muted data-popup-open:text-foreground [&_svg]:size-4'

/** A button for `corner`, in the same style as the drawer's own. */
function SheetCornerButton({ className, ...props }: React.ComponentProps<'button'>) {
  return <button type="button" className={cn(CORNER_BUTTON, className)} {...props} />
}

function SheetContent({
  className,
  children,
  side = 'right',
  showCloseButton = true,
  corner,
  remember,
  defaultLook = 'drawer',
  canOverlay = side === 'right',
  look: fixedLook,
  wide = false,
  full = false,
  style,
  ...props
}: SheetPrimitive.Popup.Props & {
  side?: 'top' | 'right' | 'bottom' | 'left'
  showCloseButton?: boolean
  /** The drawer's own controls in its top corner, before the look switch and the X (SheetCornerButton). */
  corner?: React.ReactNode
  /** Remembers, under this name, the width the drawer was dragged to and whether it last opened as an overlay. */
  remember?: string
  /** How it opens until someone switches it. */
  defaultLook?: SheetLook
  /** Every drawer from the right can turn into an overlay, with one button beside its X. */
  canOverlay?: boolean
  /** Always opens this way, with no switch (an artifact is always an overlay, Keller, Nov 24). */
  look?: SheetLook
  /** As an overlay, as wide as Settings instead of the narrower peek: room for a side panel beside the column. */
  wide?: boolean
  /** As an overlay, over the whole page beside the nav instead, with no dim (an artifact's full screen, Keller, Nov 24). */
  full?: boolean
}) {
  const [node, setNode] = React.useState<HTMLDivElement | null>(null)
  const [measured, setMeasured] = React.useState(0)
  React.useEffect(() => {
    if (!node) return
    const ro = new ResizeObserver(() => setMeasured(node.getBoundingClientRect().width))
    ro.observe(node)
    return () => ro.disconnect()
  }, [node])
  const [saved, setSaved] = usePanelWidth(remember ? `sheet.${remember}` : undefined, 0)
  const [width, setWidth] = React.useState(saved)
  const [chosen, setLook] = useRememberedLook(canOverlay ? remember : undefined, defaultLook)
  const look: SheetLook = fixedLook ?? (canOverlay ? chosen : 'drawer')
  const switchable = canOverlay && !fixedLook
  const overlay = look === 'overlay'
  const page = usePageRect(overlay && full)
  const resizable = !overlay && (side === 'left' || side === 'right')
  const onWidth = (w: number) => {
    setWidth(w)
    setSaved(w)
  }
  // The fade out holds the sheet invisible until the new look is drawn, then the fade in takes over before the
  // browser paints, so the sheet never shows in its new place at full strength first.
  const fading = React.useRef<Animation | null>(null)
  const landing = React.useRef(false)
  const mounted = React.useRef(true)
  React.useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const switchLook = (next: SheetLook) => {
    if (next === look || fading.current) return
    if (!node || prefersReducedMotion() || typeof node.animate !== 'function') {
      setLook(next)
      return
    }
    const out = node.animate([{ opacity: 1 }, { opacity: 0 }], { ...FADE_OUT, fill: 'forwards' })
    fading.current = out
    out.finished.then(
      () => {
        if (!mounted.current) return
        landing.current = true
        setLook(next)
      },
      () => {
        fading.current = null
      }
    )
  }
  React.useLayoutEffect(() => {
    if (!landing.current || !node) return
    landing.current = false
    node.animate([{ opacity: 0 }, { opacity: 1 }], FADE_IN)
    fading.current?.cancel()
    fading.current = null
  }, [look, node])
  const SwitchIcon = overlay ? PanelRightIcon : AppWindowIcon
  const switchLabel = overlay ? 'Open as a drawer' : 'Open as an overlay'
  return (
    <SheetPortal>
      {!page && <SheetOverlay data-look={look} />}
      <SheetPrimitive.Popup
        data-slot="sheet-content"
        data-look={look}
        className={cn(
          'fixed z-50 flex flex-col gap-4 bg-background shadow-sm transition-none data-closed:animate-out data-closed:duration-300 data-open:animate-in data-open:duration-500',
          !overlay &&
            side === 'right' &&
            'inset-y-0 right-0 h-full w-3/4 border-l data-closed:slide-out-to-right data-open:slide-in-from-right sm:max-w-sm',
          side === 'left' &&
            'inset-y-0 left-0 h-full w-3/4 border-r data-closed:slide-out-to-left data-open:slide-in-from-left sm:max-w-sm',
          side === 'top' &&
            'inset-x-0 top-0 h-auto border-b data-closed:slide-out-to-top data-open:slide-in-from-top',
          side === 'bottom' &&
            'inset-x-0 bottom-0 h-auto border-t data-closed:slide-out-to-bottom data-open:slide-in-from-bottom',
          className,
          // Settings' look: one paper sheet in the middle of the window, as tall as Settings. It comes after the
          // drawer's own classes so its size wins over the drawer's width.
          overlay &&
            'top-1/2 left-1/2 h-(--peek-h) max-w-none -translate-x-1/2 -translate-y-1/2 rounded-dialog border-0 shadow-none outline-none data-closed:duration-200 data-closed:fade-out-0 data-closed:zoom-out-95 data-open:duration-200 data-open:fade-in-0 data-open:zoom-in-95 sm:max-w-none',
          overlay && (wide ? 'w-(--settings-w)' : 'w-(--peek-w)'),
          // Full screen: the page's own place and corners, beside the nav.
          page && 'h-auto w-auto translate-x-0 translate-y-0 rounded-sheet'
        )}
        style={
          page
            ? { top: page.top, left: page.left, width: page.width, height: page.height, ...style }
            : resizable && width > 0
              ? { width, maxWidth: 'calc(100vw - 3rem)', ...style }
              : style
        }
        ref={setNode}
        {...props}
      >
        {resizable && (
          // Fixed to the sheet's inner edge so it stays put when the sheet scrolls.
          <ResizeHandle
            edge={side === 'right' ? 'left' : 'right'}
            getWidth={() => node?.getBoundingClientRect().width ?? width}
            onWidth={onWidth}
            min={320}
            max={1400}
            className="fixed left-auto right-auto"
            style={side === 'right' ? { right: measured - 4 } : { left: measured - 4 }}
          />
        )}
        <SetSheetLookContext.Provider value={switchable ? switchLook : () => {}}>
          <SheetLookContext.Provider value={look}>{children}</SheetLookContext.Provider>
        </SetSheetLookContext.Provider>
        {showCloseButton && (
          <div
            data-slot="sheet-corner"
            className="absolute top-(--settings-close-inset) right-(--settings-close-inset) z-10 flex items-center gap-1"
          >
            {corner}
            {switchable && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      className={CORNER_BUTTON}
                      aria-label={switchLabel}
                      onClick={() => switchLook(overlay ? 'drawer' : 'overlay')}
                    />
                  }
                >
                  <SwitchIcon />
                </TooltipTrigger>
                <TooltipContent>{switchLabel}</TooltipContent>
              </Tooltip>
            )}
            <SheetPrimitive.Close className={CORNER_BUTTON}>
              <XIcon />
              <span className="sr-only">Close</span>
            </SheetPrimitive.Close>
          </div>
        )}
      </SheetPrimitive.Popup>
    </SheetPortal>
  )
}

/** What a drawer holds: its full width as a drawer, and a column in the middle when it opens as an overlay. */
function SheetColumn({ className, ...props }: React.ComponentProps<'div'>) {
  const look = useSheetLook()
  return (
    <div
      data-slot="sheet-column"
      className={cn(look === 'overlay' && 'mx-auto w-full max-w-2xl', className)}
      {...props}
    />
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-header"
      className={cn('flex flex-col gap-1.5 p-4', className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn('mt-auto flex flex-col gap-2 p-4', className)}
      {...props}
    />
  )
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn('type-subhead text-foreground', className)}
      {...props}
    />
  )
}

function SheetDescription({ className, ...props }: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetColumn,
  SheetCornerButton,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
  useSheetLook,
  useSetSheetLook
}
