import { picksOf } from "@imhogen/engine/fields/multi-pick"

export type AskedQuestion = {
  id: string
  question: string
  // Its phases, such as "P2, P5".
  downstream: string
}

// The research questions a phase must answer that no objective of it names. Pure.
export function unansweredQuestions(
  questions: readonly AskedQuestion[],
  // The Research Question / Gap of each objective.
  answers: readonly string[],
  phase: string
): string[] {
  const answered = new Set(answers.flatMap((each) => picksOf(each)))

  return questions.flatMap(({ id, question, downstream }) =>
    question.trim() !== "" &&
    picksOf(downstream).includes(phase) &&
    !answered.has(id)
      ? [id]
      : []
  )
}
