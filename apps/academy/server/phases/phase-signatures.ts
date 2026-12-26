import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, inArray, isNull } from "drizzle-orm"

import {
  people,
  personProjectRoles,
  phaseSignatures,
  studentRoles,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import {
  isPhaseWorkbook,
  phaseSigners,
  type SignerRow,
  type SigningRole,
} from "@/lib/phase-signers"

type PhaseOf = { projectId: string; workbook: Workbook }

export type Signed = {
  id: string
  role: string
  personId: string
  name: string
  signedAt: Date
  comment: string | null
  version: string
}

export const signersOf = (workbook: Workbook): readonly SignerRow[] =>
  isPhaseWorkbook(workbook) ? phaseSigners[workbook] : []

export const isFor = (roles: SignerRow, role: string) =>
  roles.some((each) => each === role)

// The signatures that went with one submission, or without one those given since
// the phase last opened, whether or not they still count.
export function signaturesOf(
  database: Reader,
  { projectId, workbook }: PhaseOf,
  submissionId?: string
): Promise<Signed[]> {
  return database
    .select({
      id: phaseSignatures.id,
      role: phaseSignatures.role,
      personId: phaseSignatures.personId,
      name: people.name,
      signedAt: phaseSignatures.signedAt,
      comment: phaseSignatures.comment,
      version: phaseSignatures.version,
    })
    .from(phaseSignatures)
    .innerJoin(people, eq(people.id, phaseSignatures.personId))
    .where(
      and(
        eq(phaseSignatures.projectId, projectId),
        eq(phaseSignatures.workbook, workbook),
        submissionId === undefined
          ? isNull(phaseSignatures.submissionId)
          : eq(phaseSignatures.submissionId, submissionId)
      )
    )
}

export type RoleHolder = { role: SigningRole; name: string }

// Who holds each role that may sign, now.
export async function signingHolders(
  database: Reader,
  projectId: string
): Promise<RoleHolder[]> {
  const held = await database
    .select({ role: personProjectRoles.role, name: people.name })
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(
      and(
        eq(personProjectRoles.projectId, projectId),
        inArray(personProjectRoles.role, [...studentRoles])
      )
    )
    .orderBy(asc(people.name), asc(people.id))

  return held.flatMap(({ role, name }) => {
    const signing = studentRoles.find((each) => each === role)

    return signing ? [{ role: signing, name }] : []
  })
}

export type RowSignature = {
  roles: SignerRow
  // Everyone who may sign it now. Empty while nobody holds the role.
  holders: string[]
  // The last signature on it. `counts` is false once the work changed.
  signed?: Signed & { counts: boolean }
}

// One entry for each row of the phase's sign-off.
export const rowsOf = (
  workbook: Workbook,
  {
    holders,
    signatures,
    counts,
  }: {
    holders: readonly RoleHolder[]
    signatures: readonly Signed[]
    counts: (signature: Signed) => boolean
  }
): RowSignature[] =>
  signersOf(workbook).map((roles) => {
    const signed = signatures.find(({ role }) => isFor(roles, role))

    return {
      roles,
      holders: [
        ...new Set(
          holders
            .filter(({ role }) => isFor(roles, role))
            .map(({ name }) => name)
        ),
      ],
      signed: signed && { ...signed, counts: counts(signed) },
    }
  })
