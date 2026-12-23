import { and, asc, eq, sql } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "@/db"
import {
  projects,
  workCellLog,
  workCells,
  workCellStatuses,
  type JsonValue,
  type WorkCellStatus,
} from "@/db/schema"
import { FABRICATION_HUB } from "@/lib/fabrication-hub"
import type { Transaction } from "@imhogen/engine/audit"
import { accessRow } from "@/server/permissions/permissions"
import {
  PermissionDeniedError,
  companyRolesOf,
} from "@/server/permissions/permissions"

type Reader = Pick<Transaction, "select">

// A change to a machine that cannot be made, said so the WS can fix it.
export class WorkCellError extends Error {}

// What a person may do on the fabrication page, from their company roles
// and the matrix's D8 row: the WS keeps the machines, the PM, PO and CR
// read, everyone else does not see it.
export async function hubAccessOf(
  database: Reader,
  personId: string
): Promise<"write" | "read" | undefined> {
  const row = accessRow(FABRICATION_HUB) ?? {}
  const held = await companyRolesOf(database, personId)

  if (held.some((role) => row[role] === "RW")) {
    return "write"
  }

  return held.some((role) => row[role] !== undefined) ? "read" : undefined
}

export type Build = {
  projectId: string
  requestId: string
  name: string
  client: string | null
  supervisor: string | null
  inspections: number
}

// Every active project in fabrication: Workbook 8 open (its D7.7 locked)
// and its D8.6 not locked yet, oldest first, with its client, the
// Supervisor on its latest D8.1 and how many D8.5 inspections have locked.
export async function buildsInFabrication(database: Reader): Promise<Build[]> {
  const rows = await database
    .select({
      projectId: projects.id,
      requestId: projects.requestId,
      name: projects.name,
      client: sql<string | null>`(
        SELECT p.name FROM person_project_roles r
          JOIN people p ON p.id = r.person_id
         WHERE r.project_id = projects.id AND r.role = 'Client'
         ORDER BY p.name LIMIT 1)`,
      supervisor: sql<string | null>`(
        SELECT nullif(t.payload->>'supervisor', '') FROM tool_records t
         WHERE t.project_id = projects.id AND t.tool_id = 'D8.1'
           AND t.state <> 'void'
         ORDER BY t.created_at DESC, t.cycle DESC LIMIT 1)`,
      inspections: sql<number>`(
        SELECT count(*)::int FROM tool_records t
         WHERE t.project_id = projects.id AND t.tool_id = 'D8.5'
           AND t.state = 'locked')`,
    })
    .from(projects)
    .where(
      and(
        eq(projects.status, "active"),
        sql`EXISTS (SELECT 1 FROM tool_records t
          WHERE t.project_id = projects.id AND t.tool_id = 'D7.7'
            AND t.state = 'locked')`,
        sql`NOT EXISTS (SELECT 1 FROM tool_records t
          WHERE t.project_id = projects.id AND t.tool_id = 'D8.6'
            AND t.state = 'locked')`
      )
    )
    .orderBy(asc(projects.createdAt), asc(projects.name))

  return rows
}

export type WorkCell = {
  id: string
  name: string
  status: WorkCellStatus
  projectId: string | null
  updatedAt: Date
}

// The shop's machines, in the order they were added.
export async function workCellList(database: Reader): Promise<WorkCell[]> {
  return database
    .select({
      id: workCells.id,
      name: workCells.name,
      status: workCells.status,
      projectId: workCells.projectId,
      updatedAt: workCells.updatedAt,
    })
    .from(workCells)
    .orderBy(asc(workCells.createdAt), asc(workCells.name))
}

const cellInput = z.object({
  name: z.string(),
  status: z.enum(workCellStatuses),
  projectId: z.uuid().nullable(),
})

export type WorkCellInput = z.infer<typeof cellInput>

// Holds the project's row until the transaction ends, so its D8.6 cannot
// lock, and free its machines, between the check and the write.
async function holdProject(transaction: Transaction, projectId: string) {
  await transaction
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, projectId))
    .for("update")
}

// What a machine is stored as, or why it cannot be: a name, and a project
// in fabrication while In Use, none while Idle. Run inside the write's
// transaction, the project held.
async function checked(
  transaction: Transaction,
  input: WorkCellInput
): Promise<WorkCellInput> {
  const parsed = cellInput.safeParse(input)

  if (!parsed.success) {
    throw new WorkCellError("Check the machine and try again")
  }

  const name = parsed.data.name.trim()

  if (name === "") {
    throw new WorkCellError("Name the machine or work cell")
  }

  if (parsed.data.status === "idle") {
    return { name, status: "idle", projectId: null }
  }

  if (!parsed.data.projectId) {
    throw new WorkCellError("Pick the project it is working on")
  }

  await holdProject(transaction, parsed.data.projectId)

  const builds = await buildsInFabrication(transaction)

  if (!builds.some((build) => build.projectId === parsed.data.projectId)) {
    throw new WorkCellError("That project is not in fabrication")
  }

  return { name, status: "in_use", projectId: parsed.data.projectId }
}

async function assertKeeper(database: Reader, actor: string) {
  if ((await hubAccessOf(database, actor)) !== "write") {
    throw new PermissionDeniedError(
      "Only the Workshop Supervisor keeps the machines"
    )
  }
}

const databaseError = z.object({ code: z.string() })

// A name another machine has already, in any case: Postgres's unique
// violation, on the error or on the query error wrapping it.
function duplicate(error: Error): boolean {
  return [error, error.cause].some(
    (each) => databaseError.safeParse(each).data?.code === "23505"
  )
}

const asLogged = (cell: Pick<WorkCell, "name" | "status" | "projectId">) =>
  ({
    name: cell.name,
    status: cell.status,
    projectId: cell.projectId,
  }) satisfies JsonValue

async function saving<T>(name: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write()
  } catch (error) {
    if (error instanceof Error && duplicate(error)) {
      throw new WorkCellError(`${name} is already listed`)
    }

    throw error
  }
}

export async function addWorkCell(
  database: Database,
  actor: string,
  input: WorkCellInput
): Promise<WorkCell> {
  await assertKeeper(database, actor)

  return saving(input.name.trim(), () =>
    database.transaction(async (transaction) => {
      const cell = await checked(transaction, input)

      const [added] = await transaction
        .insert(workCells)
        .values({ ...cell, updatedBy: actor })
        .returning()

      await transaction.insert(workCellLog).values({
        workCellId: added!.id,
        name: added!.name,
        actorId: actor,
        action: "added",
        newValue: asLogged(added!),
      })

      return added!
    })
  )
}

export async function changeWorkCell(
  database: Database,
  actor: string,
  id: string,
  input: WorkCellInput
): Promise<WorkCell> {
  await assertKeeper(database, actor)

  return saving(input.name.trim(), () =>
    database.transaction(async (transaction) => {
      const cell = await checked(transaction, input)

      const [before] = await transaction
        .select()
        .from(workCells)
        .where(eq(workCells.id, id))
        .for("update")

      if (!before) {
        throw new WorkCellError("That machine is no longer listed")
      }

      const [after] = await transaction
        .update(workCells)
        .set({ ...cell, updatedBy: actor, updatedAt: new Date() })
        .where(eq(workCells.id, id))
        .returning()

      await transaction.insert(workCellLog).values({
        workCellId: id,
        name: after!.name,
        actorId: actor,
        action: "changed",
        oldValue: asLogged(before),
        newValue: asLogged(after!),
      })

      return after!
    })
  )
}

export async function removeWorkCell(
  database: Database,
  actor: string,
  id: string
): Promise<void> {
  await assertKeeper(database, actor)

  await database.transaction(async (transaction) => {
    const [removed] = await transaction
      .delete(workCells)
      .where(eq(workCells.id, id))
      .returning()

    if (!removed) {
      return
    }

    await transaction.insert(workCellLog).values({
      workCellId: id,
      name: removed.name,
      actorId: actor,
      action: "removed",
      oldValue: asLogged(removed),
    })
  })
}

// Sets Idle every machine still working on a project that leaves
// fabrication, as its D8.6 locks, logged as the person whose signature
// locked it.
export async function freeWorkCells(
  transaction: Transaction,
  actor: string,
  projectId: string
): Promise<void> {
  await holdProject(transaction, projectId)

  const freed = await transaction
    .update(workCells)
    .set({
      status: "idle",
      projectId: null,
      updatedBy: actor,
      updatedAt: new Date(),
    })
    .where(eq(workCells.projectId, projectId))
    .returning()

  if (freed.length === 0) {
    return
  }

  await transaction.insert(workCellLog).values(
    freed.map((cell) => ({
      workCellId: cell.id,
      name: cell.name,
      actorId: actor,
      action: "freed" as const,
      oldValue: { name: cell.name, status: "in_use", projectId },
      newValue: asLogged(cell),
    }))
  )
}
