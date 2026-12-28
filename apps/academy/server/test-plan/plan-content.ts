import type { JsonObject } from "@imhogen/engine/db/schema"
import { getTool } from "@imhogen/engine/tools/registry"

import { tableOf } from "@/lib/gate"
import { DOE_PLAN } from "@/lib/tool-id"
import { hashOf } from "@/server/thesis/chapter-content"

// The hash of everything the team wrote in its test plan: what a request, an approval
// and a decision are about. What the app fills in is no part of it, such as the order of
// a run and the highest ID given, so typing the old values back gives the old hash.
// Nothing for a plan nobody started, or where its screen is not built yet.
export function planHashOf(payload: JsonObject | undefined) {
  const plan = getTool(DOE_PLAN)

  if (!payload || !plan) {
    return undefined
  }

  const written = plan.fields.flatMap((field) => {
    const held = payload[field.key]

    if (("systemFilled" in field && field.systemFilled) || held === undefined) {
      return []
    }

    if (field.type !== "table") {
      return [[field.key, held] as const]
    }

    const typed = field.columns.filter(({ systemFilled }) => !systemFilled)

    const rows = tableOf(payload, field.key).map((row): JsonObject =>
      Object.fromEntries(typed.map(({ key }) => [key, row[key] ?? null]))
    )

    return [[field.key, rows] as const]
  })

  return hashOf(Object.fromEntries(written))
}
