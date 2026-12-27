import type { ReactNode } from "react"

import { questions } from "@/components/projects/form-section"
import { RouteSummary } from "@/components/projects/route-summary"
import { outputNames } from "@/lib/project-fields"
import type { RouteAnswers } from "@/lib/project-routes"

// An answer of the project form as text, under its question.
export function Answer({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      <span className="[overflow-wrap:anywhere] whitespace-pre-line text-[var(--text-body)]">
        {children}
      </span>
    </div>
  )
}

// The section Route as text, for whoever may not change it and for a linked project,
// which keeps its route.
export function RouteAnswer({ answers }: { answers: RouteAnswers }) {
  return (
    <>
      <Answer label={questions.output}>{outputNames[answers.output]}</Answer>
      {answers.researchFirst !== null && (
        <Answer label={questions.researchFirst}>
          {answers.researchFirst ? "Yes" : "No"}
        </Answer>
      )}
      <RouteSummary answers={answers} />
    </>
  )
}
