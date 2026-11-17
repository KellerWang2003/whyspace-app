import { Field, FieldLabel } from '@/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { MY_PROJECTS } from '@/lib/workspace'

// The whole workspace, as the select's own value. To whoever uses the field it's an empty id.
const WHOLE = 'whole'

// What an emailed invite gives. The whole workspace makes a member, who is in every project. One
// project gives limited access: they see only that project and its people, and can't invite
// people or start projects. An empty id is the whole workspace. There's no helper text under it:
// the list says which is which, and the field then reads "Whiskr only".
export function AccessField({
  value,
  onChange
}: {
  value: string
  onChange: (projectId: string) => void
}) {
  const items = [
    { value: WHOLE, label: 'Whole workspace' },
    ...MY_PROJECTS.map((p) => ({ value: p.id, label: `${p.name} only` }))
  ]
  return (
    <Field>
      <FieldLabel>Access</FieldLabel>
      <Select
        items={items}
        value={value || WHOLE}
        onValueChange={(v) => v !== null && onChange(v === WHOLE ? '' : v)}
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={WHOLE}>Whole workspace</SelectItem>
          {MY_PROJECTS.length > 0 && (
            <>
              <SelectSeparator />
              <SelectGroup>
                <SelectLabel>Limited access</SelectLabel>
                {MY_PROJECTS.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </>
          )}
        </SelectContent>
      </Select>
    </Field>
  )
}
