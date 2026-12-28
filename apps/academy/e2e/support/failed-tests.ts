import { and, eq } from "drizzle-orm"

import { projectCalendarDates } from "@/db/schema"
import { explainTest } from "@/server/phases/explain-test"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { sampleTests, SHEET } from "@/scripts/db/sample-tests"
import { calendarsOf } from "@/server/projects/calendar-rows"
import { changeRoles } from "@/server/projects/change-people"

import { asPerson, withDatabase } from "./data"
import { makePrototype } from "./prototype"

export const WHY = "The chute lip has no seal."

export const NEXT = "Add a food-grade gasket and repeat the 20-hour wash."

type Asked = {
  // Without it TST-01 fails too, and neither failure is explained.
  isExplained?: boolean
  isSubmitted?: boolean
}

// A product design project whose phase of the tests is open, on its target date, with
// TST-06 failed. The leader holds every role that signs, and nobody signed.
export async function makeFailedTest({
  isExplained = true,
  isSubmitted = false,
}: Asked = {}) {
  const made = await makePrototype()
  const { project, leader } = made
  const projectId = project.id
  const at = { projectId, workbook: "02F" }

  await withDatabase(async (database) => {
    const ctx = asPerson(database, leader)
    const { agreed } = await calendarsOf(database, projectId)

    await changeRoles({
      ctx,
      input: { projectId, personId: leader.id, roles: ["CA", "TE"] },
    })
    await database
      .update(projectCalendarDates)
      .set({ targetDate: new Date().toISOString().slice(0, 10) })
      .where(
        and(
          eq(projectCalendarDates.calendarId, agreed!.id),
          eq(projectCalendarDates.phase, 6)
        )
      )
    await saveScreen({
      ctx,
      input: {
        projectId,
        toolId: "S6",
        values: sampleTests(
          isExplained ? SHEET : { ...SHEET, "TST-01": "Fail" }
        ),
      },
    })

    for (const item of ["REL-01", "REL-02"]) {
      await tickRelease({ ctx, input: { ...at, item, isChecked: true } })
    }

    if (isExplained) {
      await explainTest({
        ctx,
        input: { ...at, testId: "TST-06", why: WHY, next: NEXT },
      })
    }

    if (!isSubmitted) {
      return
    }

    for (const role of ["PL", "CA", "TE"] as const) {
      const { version } = await readPhase({ ctx, input: at })

      await signPhase({ ctx, input: { ...at, role, version, comment: "" } })
    }

    await submitPhase({ ctx, input: { ...at, asksThesisOnly: true } })
  })

  return made
}
