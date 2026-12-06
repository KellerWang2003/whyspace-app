import type { ComponentProps } from 'react'
import ReactMarkdown, { type Components, type Options } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Checkbox } from '@/components/ui/checkbox'
import { OutsidePicture, StoredPicture, storedPicturePath } from '@/components/app/doc-picture'
import { platform } from '@/lib/platform'
import { cn } from '@/lib/utils'

// A Markdown doc laid out in the theme (Keller, Nov 23): what AI tools save and .md uploads. Titles in the serif,
// everything else in the app's sans, tables with hairlines, task lists with the app's checkbox. Raw HTML in a doc is
// dropped, never run: the text can come from an AI tool. Links open in the browser. Pictures come from Whyspace's
// own store (doc-picture.tsx).

// react-markdown hands every element its syntax tree node too; it isn't for the page.
function bare<P extends { node?: unknown }>(props: P): Omit<P, 'node'> {
  const rest = { ...props }
  delete rest.node
  return rest
}

const COMPONENTS: Components = {
  h1: ({ className, ...props }) => (
    <h1 className={cn('mb-3 type-title text-foreground first:mt-0', className)} {...bare(props)} />
  ),
  h2: ({ className, ...props }) => (
    <h2
      className={cn('mt-7 mb-2 type-subhead text-foreground first:mt-0', className)}
      {...bare(props)}
    />
  ),
  h3: ({ className, ...props }) => (
    <h3
      className={cn('mt-5 mb-1.5 type-section text-foreground first:mt-0', className)}
      {...bare(props)}
    />
  ),
  h4: ({ className, ...props }) => (
    <h4
      className={cn('mt-4 mb-1 type-section text-foreground first:mt-0', className)}
      {...bare(props)}
    />
  ),
  h5: ({ className, ...props }) => (
    <h5
      className={cn('mt-4 mb-1 type-section text-muted-foreground', className)}
      {...bare(props)}
    />
  ),
  h6: ({ className, ...props }) => (
    <h6
      className={cn('mt-4 mb-1 type-section text-muted-foreground', className)}
      {...bare(props)}
    />
  ),
  p: ({ className, ...props }) => (
    <p className={cn('mb-3 last:mb-0', className)} {...bare(props)} />
  ),
  ul: ({ className, ...props }) => (
    <ul
      className={cn(
        'mb-3 list-disc pl-5 marker:text-muted-foreground',
        // A task list lines its boxes up with the text instead of bullets.
        className?.includes('contains-task-list') && 'list-none pl-0',
        className
      )}
      {...bare(props)}
    />
  ),
  ol: ({ className, ...props }) => (
    <ol
      className={cn('mb-3 list-decimal pl-5 marker:text-muted-foreground', className)}
      {...bare(props)}
    />
  ),
  li: ({ className, ...props }) => (
    <li
      className={cn(
        'my-1 pl-0.5 [&>ol]:mt-1 [&>ol]:mb-0 [&>ul]:mt-1 [&>ul]:mb-0',
        className?.includes('task-list-item') && 'flex items-start gap-2.5 pl-0',
        className
      )}
      {...bare(props)}
    />
  ),
  input: ({ checked, type }) =>
    type === 'checkbox' ? (
      <Checkbox
        checked={!!checked}
        readOnly
        tabIndex={-1}
        aria-hidden
        className="pointer-events-none mt-0.5 bg-paper"
      />
    ) : null,
  a: ({ className, href, children, ...props }) => (
    <a
      {...bare(props)}
      href={href}
      onClick={(e) => {
        e.preventDefault()
        if (href && /^(https?:|mailto:)/i.test(href)) platform.openExternal(href)
      }}
      className={cn(
        'text-foreground underline decoration-border underline-offset-3 hover:decoration-foreground',
        className
      )}
    >
      {children}
    </a>
  ),
  strong: ({ className, ...props }) => (
    <strong className={cn('font-semibold text-foreground', className)} {...bare(props)} />
  ),
  blockquote: ({ className, ...props }) => (
    <blockquote
      className={cn('mb-3 border-l-2 pl-3.5 text-muted-foreground', className)}
      {...bare(props)}
    />
  ),
  hr: ({ className, ...props }) => (
    <hr className={cn('my-6 border-border', className)} {...bare(props)} />
  ),
  code: ({ className, ...props }) => (
    <code
      className={cn('rounded-md bg-muted px-1 py-0.5 font-mono text-foreground', className)}
      {...bare(props)}
    />
  ),
  pre: ({ className, ...props }) => (
    <pre
      className={cn(
        'mb-3 overflow-x-auto rounded-card-inner bg-muted p-3 font-mono [&>code]:bg-transparent [&>code]:p-0',
        className
      )}
      {...bare(props)}
    />
  ),
  table: ({ className, ...props }) => (
    <div className="mb-3 overflow-x-auto">
      <table className={cn('w-full border-collapse text-left', className)} {...bare(props)} />
    </div>
  ),
  th: ({ className, ...props }) => (
    <th
      className={cn(
        'border-b py-1.5 pr-3 type-caption font-medium text-muted-foreground',
        className
      )}
      {...bare(props)}
    />
  ),
  td: ({ className, ...props }) => (
    <td className={cn('border-b py-2 pr-3 align-top', className)} {...bare(props)} />
  ),
  // A picture kept in Whyspace develops through a bloom as it arrives (components/app/doc-picture.tsx). One from
  // another site is never loaded here: it shows as a line that opens it in the browser.
  img: ({ className, alt, src }) => {
    if (typeof src !== 'string' || !src) return null
    const path = storedPicturePath(src)
    if (path) return <StoredPicture path={path} alt={alt ?? ''} className={className} />
    if (/^https?:\/\//i.test(src)) return <OutsidePicture src={src} alt={alt ?? ''} />
    return null
  }
}

export function Markdown({
  text,
  plugins = [],
  className,
  ...props
}: {
  text: string
  // More remark plugins after GFM, like the one that marks what a version added (app/artifact-doc.ts).
  plugins?: NonNullable<Options['remarkPlugins']>
} & Omit<ComponentProps<'div'>, 'children'>) {
  return (
    <div className={cn('type-body leading-6 text-foreground/85 select-text', className)} {...props}>
      <ReactMarkdown remarkPlugins={[remarkGfm, ...plugins]} skipHtml components={COMPONENTS}>
        {text}
      </ReactMarkdown>
    </div>
  )
}
