import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"

import { minutesCorrections } from "@/db/schema"
import { correctionFields } from "@/lib/minutes/correction"
import { whyNotCorrect } from "@/lib/minutes/steps"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { changeFinal, type OneMinutes } from "./change-final"
import { assertMay } from "./minutes-errors"
import { minutesPeople, personLabel } from "./minutes-people"
import { tellCorrected } from "./tell-minutes"

// Adds a dated note under finished minutes. Their text stays as it is.
export async function correctMinutes({
  ctx,
  input: { text, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: OneMinutes & { text: string }
  now?: Date
}): Promise<void> {
  await changeFinal({ ctx, input }, async (inside) => {
    const { transaction, actor, minutes, doer, standing } = inside

    assertMay(whyNotCorrect({ ...minutes, standing }, doer))

    const read = correctionFields.safeParse({ text })

    if (!read.success) {
      throw invalidInput(read.error)
    }

    const people = await minutesPeople(transaction, input.projectId)

    const [added] = await transaction
      .insert(minutesCorrections)
      .values({
        minutesId: minutes.id,
        text: read.data.text,
        writtenBy: actor,
        // Whoever corrects has a role on the project.
        writtenByName: personLabel(
          people.everyone.find(({ id }) => id === actor)!
        ),
        writtenAt: now,
      })
      .returning({ id: minutesCorrections.id })

    await tellCorrected({ ...inside, people })
    await writeAudit(
      transaction,
      {
        recordId: null,
        projectId: input.projectId,
        actor,
        action: "updated",
        at: now,
      },
      [
        {
          field: `minutes.${minutes.id}.corrections.${added!.id}`,
          oldValue: null,
          newValue: read.data.text,
        },
      ]
    )
  })
}
