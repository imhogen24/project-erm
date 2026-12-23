import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { people, toolRecords, type JsonObject } from "@/db/schema"
import type { Fills } from "@imhogen/engine/tools/placeholders"
import {
  FIRST_PACKAGE,
  REVISED_TDP,
  packageVersionFor,
  revisedFiles,
} from "@/lib/revised-tdp"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf } from "@imhogen/engine/records/project-reads"
import type { ShownRecord } from "@/server/records/system-values"

type Reader = Pick<Transaction, "select">

const text = z.string().trim().min(1)

const signature = z
  .object({
    aeSignature: z
      .object({ signedBy: z.string(), signedAt: z.string() })
      .optional()
      .catch(undefined),
  })
  .catch({})

// The package this round's revision replaces: D6.1's v1.0 in round 1, and
// after that the version the last round's locked D6.8 compiled.
export async function previousPackageOf(
  database: Reader,
  projectId: string,
  cycle: number
): Promise<string> {
  if (cycle <= 1) {
    return FIRST_PACKAGE
  }

  const [last] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, REVISED_TDP),
        eq(toolRecords.cycle, cycle - 1),
        eq(toolRecords.state, "locked")
      )
    )

  const version = text.safeParse(last?.payload.newVersion)

  return version.success ? version.data : packageVersionFor(cycle - 1)
}

// Where D6.8 starts before the AE saves anything: the round's next version,
// and the sheet's four files, each on that version.
export function revisedTdpStart(cycle: number): JsonObject {
  const newVersion = packageVersionFor(cycle)

  return {
    newVersion,
    files: revisedFiles.map((description) => ({
      description,
      version: newVersion,
    })),
  }
}

// What 1.0 and 4.0 show that the system fills, read live: who compiles it
// (the AE who signed, else the AE filling it in, else the project's AE),
// the day the record was started (today before it is), the package it
// replaces, and the day the AE signed.
export async function revisedTdpValues(
  database: Reader,
  projectId: string,
  record: ShownRecord,
  writer: string | undefined,
  cycle: number,
  today = new Date()
): Promise<JsonObject> {
  const payload = record?.payload ?? {}
  const signed = signature.parse(payload).aeSignature

  const [previousPackage, signer, holder, [saved]] = await Promise.all([
    previousPackageOf(database, projectId, cycle),
    signed
      ? database
          .select({ name: people.name })
          .from(people)
          .where(eq(people.id, signed.signedBy))
      : [],
    holderOf(database, projectId, "AE"),
    record && record.state !== "notStarted"
      ? database
          .select({ createdAt: toolRecords.createdAt })
          .from(toolRecords)
          .where(eq(toolRecords.id, record.id))
      : [],
  ])

  return {
    compiledBy: signer[0]?.name ?? writer ?? holder,
    compilationDate: (saved?.createdAt ?? today).toISOString().slice(0, 10),
    previousPackage,
    ...(signed && { signedDate: signed.signedAt.slice(0, 10) }),
  }
}

// What the app fills into 3.0's question: the package it replaces, as in
// "Have all older v1.0 files been moved to the "Archive" folder?".
export async function revisedTdpFills(
  database: Reader,
  projectId: string,
  cycle: number
): Promise<Fills> {
  return {
    "Previous Package": await previousPackageOf(database, projectId, cycle),
  }
}
