import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { ReactNode } from "react"

import {
  FormSection,
  questions,
  sectionTitles,
} from "@/components/projects/form-section"
import { RouteSummary } from "@/components/projects/route-summary"
import {
  academicLevelNames,
  outputNames,
  type ProjectAnswers as Answers,
} from "@/lib/project-fields"
import { teamKindNames } from "@/lib/supervisor-requests"

function Answer({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      <span className="[overflow-wrap:anywhere] whitespace-pre-line text-[var(--text-body)]">
        {children}
      </span>
    </div>
  )
}

// The project form as text, for whoever may not change it.
export function ProjectAnswers({
  code,
  answers,
}: {
  code: string
  answers: Answers
}) {
  return (
    <div>
      <FormSection title={sectionTitles.identity}>
        <Answer label={questions.code}>{code}</Answer>
        <Answer label={questions.title}>{answers.title}</Answer>
        <Answer label={questions.problemStatement}>
          {answers.problemStatement}
        </Answer>
        <Answer label={questions.academicLevel}>
          {academicLevelNames[answers.academicLevel]}
        </Answer>
        <Answer label={questions.defenceDate}>
          {shownDay(answers.defenceDate)}
        </Answer>
        <Answer label={questions.durationWeeks}>{answers.durationWeeks}</Answer>
      </FormSection>
      <FormSection title={sectionTitles.route}>
        <Answer label={questions.output}>{outputNames[answers.output]}</Answer>
        {answers.researchFirst !== null && (
          <Answer label={questions.researchFirst}>
            {answers.researchFirst ? "Yes" : "No"}
          </Answer>
        )}
        <RouteSummary answers={answers} />
      </FormSection>
      <FormSection title={sectionTitles.team}>
        <Answer label={questions.teamKind}>
          {teamKindNames[answers.teamKind]}
        </Answer>
        {answers.group !== null && (
          <Answer
            label={
              answers.teamKind === "university_course"
                ? questions.department
                : questions.association
            }
          >
            {answers.group}
          </Answer>
        )}
      </FormSection>
    </div>
  )
}
