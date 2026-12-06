import { useEffect, useRef, type ReactNode } from 'react'
import {
  EditorContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  useEditorState,
  type Editor,
  type ReactNodeViewProps
} from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import Image from '@tiptap/extension-image'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Bold, Heading, Italic, List, ListChecks } from 'lucide-react'
import { OutsidePicture, StoredPicture, storedPicturePath } from '@/components/app/doc-picture'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

// A doc kept in Whyspace, open to type in (Keller, Nov 24, "Just type"): the same Markdown it's saved as, laid out like
// the reader (globals.css, [data-doc-editor]), and editable in place like Notion. Select words to see a small bar to
// make them bold, italic, a heading or a list. It hands back the whole text as Markdown after each change; saving it
// as a new version is the overlay's job. Tables, links and pictures stay as they were saved.

// A picture in the doc stays where it is, as the same ![words](pictures/...) line, whatever is typed around it
// (Keller, Dec 6). It shows like it does in the reader: the copy Whyspace keeps, or a line for one on another site.
function PictureView({ node, selected }: ReactNodeViewProps) {
  const src = String(node.attrs.src ?? '')
  const alt = String(node.attrs.alt ?? '')
  const path = storedPicturePath(src)
  return (
    <NodeViewWrapper
      data-drag-handle
      className={cn('rounded-card-inner', selected && 'outline-2 outline-ring')}
    >
      {path ? (
        <StoredPicture path={path} alt={alt} />
      ) : /^https?:\/\//i.test(src) ? (
        <OutsidePicture src={src} alt={alt} />
      ) : null}
    </NodeViewWrapper>
  )
}

const Picture = Image.extend({
  addNodeView() {
    return ReactNodeViewRenderer(PictureView)
  }
}).configure({ inline: false, allowBase64: false })

const EXTENSIONS = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3, 4] },
    link: { openOnClick: false, autolink: true },
    underline: false
  }),
  Table,
  TableRow,
  TableHeader,
  TableCell,
  TaskList,
  TaskItem.configure({ nested: true }),
  Picture,
  Markdown
]

export function DocEditor({
  text,
  onText,
  className
}: {
  text: string
  /** The whole text as Markdown, and whether it's back to how it opened. */
  onText: (text: string, asOpened: boolean) => void
  className?: string
}) {
  // The latest handler, so the editor made once always calls the current one.
  const handler = useRef(onText)
  useEffect(() => {
    handler.current = onText
  }, [onText])
  // The text as it opened. Tiptap tidies a doc as it loads (a table gets its missing cells), which counts as a change;
  // until someone clicks in, that only moves this line, so opening a doc never starts a new version.
  const opened = useRef<string | undefined>(undefined)
  const touched = useRef(false)
  const editor = useEditor({
    extensions: EXTENSIONS,
    content: text,
    contentType: 'markdown',
    immediatelyRender: true,
    editorProps: { attributes: { 'aria-label': 'Doc', class: 'outline-none' } },
    onCreate: ({ editor: e }) => {
      opened.current = e.getMarkdown()
    },
    onFocus: () => {
      touched.current = true
    },
    onUpdate: ({ editor: e }) => {
      const markdown = e.getMarkdown()
      if (!touched.current && !e.isFocused) opened.current = markdown
      else handler.current(markdown, markdown === opened.current)
    }
  })
  return (
    <div data-doc-editor className={cn('type-body leading-6 text-foreground/85', className)}>
      <EditorContent editor={editor} />
      {editor && <FormatBar editor={editor} />}
    </div>
  )
}

// The bar over selected words. Paper with a hairline, like a menu.
function FormatBar({ editor }: { editor: Editor }) {
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      heading: e.isActive('heading'),
      list: e.isActive('bulletList'),
      tasks: e.isActive('taskList')
    })
  })
  const chain = () => editor.chain().focus()
  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: 'top', offset: 8 }}
      className="z-50 flex items-center gap-0.5 rounded-menu border bg-popover p-(--menu-pad)"
    >
      <FormatButton label="Bold" on={on.bold} onClick={() => chain().toggleBold().run()}>
        <Bold />
      </FormatButton>
      <FormatButton label="Italic" on={on.italic} onClick={() => chain().toggleItalic().run()}>
        <Italic />
      </FormatButton>
      <FormatButton
        label="Heading"
        on={on.heading}
        onClick={() => chain().toggleHeading({ level: 2 }).run()}
      >
        <Heading />
      </FormatButton>
      <span className="mx-0.5 h-5 w-px bg-border" />
      <FormatButton label="List" on={on.list} onClick={() => chain().toggleBulletList().run()}>
        <List />
      </FormatButton>
      <FormatButton label="Checklist" on={on.tasks} onClick={() => chain().toggleTaskList().run()}>
        <ListChecks />
      </FormatButton>
    </BubbleMenu>
  )
}

function FormatButton({
  label,
  on,
  onClick,
  children
}: {
  label: string
  on: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            aria-pressed={on}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClick}
            className="flex size-7 items-center justify-center rounded-menu-item text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-ring aria-pressed:bg-muted aria-pressed:text-foreground [&_svg]:size-4"
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
