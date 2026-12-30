import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  FormBox,
  FormSection,
  questions,
  sectionTitles,
} from "@/components/projects/form-section"
import { Answer, RouteAnswer } from "@/components/projects/route-answer"
import {
  academicLevelNames,
  type ProjectAnswers as Answers,
} from "@/lib/project-fields"
import { teamKindNames } from "@/lib/supervisor-requests"

// The project form as text, for whoever may not change it.
export function ProjectAnswers({
  code,
  answers,
}: {
  code: string
  answers: Answers
}) {
  return (
    <FormBox>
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
        <RouteAnswer answers={answers} />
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
    </FormBox>
  )
}
