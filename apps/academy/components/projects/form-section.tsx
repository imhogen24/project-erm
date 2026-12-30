import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// Around the sections of a form, or of its answers: with room each has its name at the left.
export function FormBox({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return <div className={cn("look-form-box", className)}>{children}</div>
}

// One section of the project form: its name, and its questions.
export function FormSection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <fieldset className="look-form-part">
      <legend className="sr-only">{title}</legend>
      <p aria-hidden className="look-form-name">
        {title}
      </p>
      <div className="look-form-questions">{children}</div>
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
