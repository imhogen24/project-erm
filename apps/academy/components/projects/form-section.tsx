import type { ReactNode } from "react"

// One section of the project form: its name at the left on a wide screen, its
// questions at the right.
export function FormSection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <fieldset className="grid gap-5 pb-10 xl:grid-cols-[minmax(12rem,1fr)_3fr] xl:gap-10">
      <legend className="sr-only">{title}</legend>
      <p aria-hidden className="text-base font-semibold">
        {title}
      </p>
      <div className="flex min-w-0 flex-col gap-5">{children}</div>
    </fieldset>
  )
}

export const sectionTitles = {
  identity: "Project identity and academic target",
  route: "Route",
  team: "Kind of team",
  people: "People",
} as const

export const questions = {
  code: "Academy Project ID",
  title: "Project Title",
  problemStatement: "Primary Problem Statement",
  academicLevel: "Academic Level",
  defenceDate: "Target Defense / Submission Date",
  durationWeeks: "Semester Duration (Weeks)",
  output: "What is the primary engineering output of your project?",
  researchFirst: "Attach applied R&D before design?",
  teamKind: "Kind of team",
  department: "Department",
  association: "Association",
  students: "Students who join",
  supervisor: "Supervisor",
} as const
