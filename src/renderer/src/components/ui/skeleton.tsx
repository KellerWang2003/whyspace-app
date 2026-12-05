import { cn } from '@/lib/utils'

/* A placeholder where content will land, in the painted wash (Keller, Dec 2). Inside a <Bloom> (components/brand/
   bloom.tsx) it's only an outline: Bloom paints it in watercolor and brings it in. On its own it's a flat wash. */
function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      className={cn('rounded-md bg-skeleton in-data-bloom:bg-transparent', className)}
      {...props}
    />
  )
}

export { Skeleton }
