import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

// A small window that gives something a new name: a group chat, a chat with your Duet. It's shown
// only while it's open, so it starts from the name as it is now.
export function RenameDialog({
  title,
  name,
  maxLength,
  onSave,
  onClose
}: {
  title: string
  name: string
  maxLength?: number
  onSave: (name: string) => void
  onClose: () => void
}) {
  const [value, setValue] = useState(name)
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">Give it a new name.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (value.trim()) onSave(value.trim())
            onClose()
          }}
        >
          <Input
            aria-label="Name"
            value={value}
            maxLength={maxLength}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
          />
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
