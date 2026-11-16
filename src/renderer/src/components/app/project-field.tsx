import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { MY_PROJECTS } from '@/lib/workspace'

// The workspace only, as the select's own value. To whoever uses the field it's an empty id.
const NONE = 'none'

// Which of your projects someone joins along with the workspace: when you invite them by email, and
// when the owner lets them in. An empty id is the workspace only. People only see the projects
// they're in, so without one the workspace looks empty to them.
export function ProjectField({
  value,
  onChange
}: {
  value: string
  onChange: (projectId: string) => void
}) {
  const projects = [
    { value: NONE, label: 'No project' },
    ...MY_PROJECTS.map((p) => ({ value: p.id, label: p.name }))
  ]
  return (
    <Field>
      <FieldLabel>Project</FieldLabel>
      <Select
        items={projects}
        value={value || NONE}
        onValueChange={(v) => v !== null && onChange(v === NONE ? '' : v)}
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {projects.map((p) => (
            <SelectItem key={p.value} value={p.value}>
              {p.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldDescription>
        {value ? 'They join this project too.' : 'They join the workspace only.'}
      </FieldDescription>
    </Field>
  )
}
