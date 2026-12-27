"use client"

import { Checkbox } from "@imhogen/ui/components/ui/checkbox"
import { Field, FieldError } from "@imhogen/ui/components/ui/field"
import { questions } from "@/components/projects/form-section"

const ERROR_ID = "students-error"

export type JoiningStudent = {
  id: string
  name: string
  roles: string[]
  isLeader: boolean
}

// The students of the source, each a tick box with their roles. The leader always
// joins.
export function StudentTiles({
  students,
  ticked,
  onChange,
  error,
}: {
  students: JoiningStudent[]
  ticked: string[]
  onChange: (ticked: string[]) => void
  error?: string
}) {
  return (
    <Field data-invalid={error !== undefined}>
      <span aria-hidden className="text-sm font-medium">
        {questions.students}
      </span>
      <div
        role="group"
        aria-label={questions.students}
        aria-describedby={error ? ERROR_ID : undefined}
        className="grid gap-2"
      >
        {students.map(({ id, name, roles, isLeader }) => (
          <label key={id} className="tile-choice items-center p-3">
            <Checkbox
              // The field fades every box in it once one is off. Only the leader's is.
              className="border-foreground/40 group-has-disabled/field:opacity-100 group-has-disabled/field:disabled:opacity-50"
              aria-label={`${name}, ${roles.join(", ")}`}
              aria-invalid={error !== undefined && !isLeader}
              checked={isLeader || ticked.includes(id)}
              disabled={isLeader}
              onCheckedChange={(checked) =>
                onChange(
                  checked
                    ? [...ticked, id]
                    : ticked.filter((each) => each !== id)
                )
              }
            />
            <span className="flex min-w-0 flex-wrap gap-x-2 text-sm">
              <span className="font-semibold [overflow-wrap:anywhere]">
                {name}
              </span>
              <span className="text-muted-foreground">{roles.join(", ")}</span>
            </span>
          </label>
        ))}
      </div>
      {error && (
        <FieldError
          id={ERROR_ID}
          className="text-sm"
          errors={[{ message: error }]}
        />
      )}
    </Field>
  )
}
