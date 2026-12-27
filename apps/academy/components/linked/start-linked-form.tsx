"use client"

import { useState } from "react"

import {
  StudentTiles,
  type JoiningStudent,
} from "@/components/linked/student-tiles"
import {
  FormSection,
  questions,
  sectionTitles,
} from "@/components/projects/form-section"
import { ProjectForm } from "@/components/projects/project-form"
import { Answer } from "@/components/projects/route-answer"
import { startLinkedAction } from "@/lib/linked-actions"
import type { ProjectForm as Values } from "@/lib/project-fields"

// The project form for a result of another project: filled in from it, its route as
// text, and who comes along.
export function StartLinkedForm({
  sourceId,
  resultId,
  startsAs,
  today,
  departments,
  associations,
  students,
  supervisor,
}: {
  sourceId: string
  resultId: string
  startsAs: Values
  today: string
  departments: string[]
  associations: string[]
  students: JoiningStudent[]
  supervisor?: string
}) {
  const [ticked, setTicked] = useState(() => students.map(({ id }) => id))
  const [error, setError] = useState<string>()

  async function create(values: Values) {
    setError(undefined)

    const result = await startLinkedAction(sourceId, resultId, values, ticked)

    if (result.status === "saved" || !result.errors.students) {
      return result
    }

    setError(result.errors.students[0])

    return result
  }

  return (
    <ProjectForm
      startsAs={startsAs}
      rules={{ today }}
      departments={departments}
      associations={associations}
      target={{ create }}
      keepsRoute
    >
      <FormSection title={sectionTitles.people}>
        <StudentTiles
          students={students}
          ticked={ticked}
          onChange={(next) => {
            setTicked(next)
            setError(undefined)
          }}
          error={error}
        />
        <Answer label={questions.supervisor}>
          {supervisor ?? "Nobody yet"}
        </Answer>
      </FormSection>
    </ProjectForm>
  )
}
