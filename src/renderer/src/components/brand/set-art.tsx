import { cn } from '@/lib/utils'

/* One painted piece from the illustration set (illustration-style.ts lists them all).
   Float pieces multiply onto the paper; tile pieces keep their own wash square. */

const ROOT = ['invite', 'no-access', 'tools']

export function setArtSrc(id: string) {
  return `${import.meta.env.BASE_URL}illustrations/${ROOT.includes(id) ? '' : 'set/'}${id}.webp`
}

export function SetArt({
  id,
  className,
  alt = ''
}: {
  id: string
  className?: string
  alt?: string
}) {
  return (
    <img
      src={setArtSrc(id)}
      alt={alt}
      draggable={false}
      className={cn('pointer-events-none block w-auto select-none mix-blend-multiply', className)}
    />
  )
}
