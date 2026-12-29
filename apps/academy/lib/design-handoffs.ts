import type { JsonObject } from "@imhogen/engine/db/schema"

import type { CarriedResult } from "@/lib/carried-result"
import { tableOf } from "@/lib/gate"

import {
  handoffsTable,
  LATER_WORK,
  NEW_LINE,
  PRODUCT,
} from "@/workbooks/04H/vault-tables"

export { LATER_WORK, NEW_LINE, PRODUCT }

const routeFor = new Map<unknown, CarriedResult["track"]>([
  [PRODUCT, "AC-PD"],
  [NEW_LINE, "AC-PR-B"],
])

// The route a handoff of P8.3 becomes a project on. None for later work, and for a row
// that does not say yet.
export const designRouteOf = (handoff: JsonObject) =>
  routeFor.get(handoff.becomes)

// Whether these answers of P8.3 name a handoff that becomes a design.
export const namesDesign = (vault: JsonObject | undefined): boolean =>
  tableOf(vault, handoffsTable.key).some(
    (handoff) => designRouteOf(handoff) !== undefined
  )
