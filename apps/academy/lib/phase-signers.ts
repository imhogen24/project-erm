import type { Workbook } from "@/db/workbook-list"
import type { studentRoles } from "@/db/schema"
import { roleTitle } from "@/lib/role-names"

export type SigningRole = (typeof studentRoles)[number]

export type PhaseWorkbook = Exclude<Workbook, "01">

// One row of a phase's sign-off. With more than one role, any one of them signs.
export type SignerRow = readonly [SigningRole, ...SigningRole[]]

const PL = ["PL"] as const

const DE = ["DE"] as const

const AN = ["AN"] as const

const CA = ["CA"] as const

const TE = ["TE"] as const

// Who signs each phase before its supervisor decides, from the sign-off register
// on each workbook's gate tab.
export const phaseSigners: Record<PhaseWorkbook, readonly SignerRow[]> = {
  "02A": [PL, DE, AN],
  "02B": [PL, DE, AN],
  "02C": [DE, AN, CA],
  "02D": [PL, DE, AN],
  "02E": [PL, DE, CA],
  "02F": [PL, CA, TE],
  "02G": [PL, ["DE", "TE"], CA],
  "03A": [PL, DE, AN],
  "03B": [PL, DE, AN],
  "03C": [PL, DE, AN],
  "03D": [PL, DE, AN],
  "03E": [PL, AN, CA],
  "03F": [PL, AN, CA],
  "03G": [PL, DE, TE],
  "03H": [PL, DE, AN],
  "04A": [PL, DE, AN],
  "04B": [DE, AN, TE],
  "04C": [PL, DE, AN],
  "04D": [PL, DE, AN],
  "04E": [PL, DE, AN],
  "04F": [DE, AN, TE],
  "04G": [PL, DE, TE],
  "04H": [PL, DE, ["TE", "AN"]],
}

export const isPhaseWorkbook = (workbook: string): workbook is PhaseWorkbook =>
  Object.hasOwn(phaseSigners, workbook)

// "DE Design Lead or TE Prototype & Test Engineer".
export const signerTitle = (roles: readonly SigningRole[]) =>
  roles.map(roleTitle).join(" or ")
