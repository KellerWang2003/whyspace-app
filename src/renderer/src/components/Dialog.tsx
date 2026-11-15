import { useLayoutEffect, useRef, type ComponentProps, type ReactNode, type RefObject } from 'react'
import { X } from 'lucide-react'
import { cx } from '../lib/cx'

type DialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  // The width: md for a short dialog like New thread, lg by default, 2xl for a decision.
  size?: 'md' | 'lg' | '2xl'
  // Where focus starts. Otherwise the first field or button inside gets it.
  initialFocus?: RefObject<HTMLElement | null>
  showCloseButton?: boolean
  // Draws the dialog in place instead of over the page, for the Components screen.
  inline?: boolean
  className?: string
  'aria-labelledby'?: string
  children: ReactNode
}

// A dialog over the page: <Dialog open={open} onOpenChange={setOpen}>. The page behind dims
// and can't be used. Esc, a click on the dimmed page or the X closes it, and focus goes back to
// whatever opened it. It's the browser's own modal <dialog>, which keeps focus inside.
export default function Dialog({
  open,
  onOpenChange,
  size = 'lg',
  initialFocus,
  showCloseButton = true,
  inline = false,
  className,
  children,
  ...aria
}: DialogProps): React.JSX.Element | null {
  const dialog = useRef<HTMLDialogElement>(null)
  const pressedOutside = useRef(false)

  // Layout effect, so closing runs while the dialog is still on the page and focus can go back.
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) {
      element.showModal()
      initialFocus?.current?.focus()
    } else if (!open && element.open) {
      element.close()
    }
  }, [open, initialFocus])

  if (inline) {
    return open ? (
      <div className={cx('dialog', className)} data-size={size} data-inline="" {...aria}>
        {children}
        {showCloseButton && <CloseButton />}
      </div>
    ) : null
  }

  // A click on the dimmed page closes the dialog. The dialog gets those clicks itself, so this
  // checks that the press began and ended outside its box: selecting text out past the edge
  // keeps it open.
  const outside = (e: React.MouseEvent<HTMLDialogElement>): boolean => {
    const box = e.currentTarget.getBoundingClientRect()
    return (
      e.target === e.currentTarget &&
      (e.clientX < box.left ||
        e.clientX > box.right ||
        e.clientY < box.top ||
        e.clientY > box.bottom)
    )
  }

  return (
    <dialog
      ref={dialog}
      className={cx('dialog', className)}
      data-size={size}
      onClose={() => onOpenChange(false)}
      onPointerDown={(e) => {
        pressedOutside.current = outside(e)
      }}
      onClick={(e) => {
        if (pressedOutside.current && outside(e)) dialog.current?.close()
      }}
      {...aria}
    >
      {open && children}
      {/* Last, so the first field gets focus when the dialog opens. */}
      {open && showCloseButton && <CloseButton onClick={() => dialog.current?.close()} />}
    </dialog>
  )
}

function CloseButton({ onClick }: { onClick?: () => void }): React.JSX.Element {
  return (
    <button type="button" className="dialog-close" aria-label="Close" onClick={onClick}>
      <X aria-hidden="true" />
    </button>
  )
}

export function DialogHeader({ className, ...props }: ComponentProps<'div'>): React.JSX.Element {
  return <div className={cx('dialog-header', className)} {...props} />
}

export function DialogTitle({ className, ...props }: ComponentProps<'h2'>): React.JSX.Element {
  return <h2 className={cx('dialog-title', className)} {...props} />
}

export function DialogFooter({ className, ...props }: ComponentProps<'div'>): React.JSX.Element {
  return <div className={cx('dialog-footer', className)} {...props} />
}
