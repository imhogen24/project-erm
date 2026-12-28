import { randomUUID } from "node:crypto"

import { createFakeTransport } from "@imhogen/engine/email"
import { asc, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  people,
  personProfiles,
  personProjectRoles,
  projects,
  voucherHistory,
  vouchers,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import type { VoucherFields } from "@/lib/voucher-fields"
import { createFirstWorkspace } from "@/server/accounts/create-first-workspace"
import { isSetUp } from "@/server/accounts/is-set-up"
import { setUpAccount } from "@/server/accounts/set-up-account"
import { startPathOf } from "@/server/projects/start-path"
import { openProject } from "@/server/projects/with-project"
import { addStaff } from "@/server/staff/staff"
import { addContact } from "@/server/supervisors/change-contacts"
import { listGroups, openGroup } from "@/server/supervisors/read-groups"
import { addGroup } from "@/server/supervisors/save-group"

import {
  listContactVouchers,
  listDepartments,
  listVouchers,
  openVoucher,
} from "./read-vouchers"
import { changeLastDay, createVoucher, stopVoucher } from "./save-voucher"

const database = createTestDatabase()

const NOW = new Date("2027-01-12T10:00:00Z")

const LATER = new Date("2027-02-01T10:00:00Z")

const CODE = "K7QW4MZT9RXA"

const KNUST = "KNUST — Kwame Nkrumah Univ. of Science & Tech"

const NOT_FOUND = { code: "NOT_FOUND", message: "Page not found" }

const STOPPED = {
  code: "INVALID_STATE",
  message: "This voucher is stopped already.",
}

let who: Record<
  | "finance"
  | "staff"
  | "contact"
  | "otherContact"
  | "associationContact"
  | "student"
  | "supervisor",
  string
>

let mechanical: string

let association: string

let project: string

const as = (actor: string) => ({ database, actor })

async function addPerson(
  name: string,
  email: string,
  persona?: "student" | "lecturer"
) {
  const [person] = await database
    .insert(people)
    .values({ name, email, emailVerified: true })
    .returning()

  if (persona) {
    await database.insert(personProfiles).values({
      persona,
      personId: person!.id,
      phone: `+23324${String(1_000_000 + email.length * 1000 + name.length)}`,
      university: KNUST,
      department: "Mechanical",
    })
  }

  return person!.id
}

const fields = (change: Partial<VoucherFields> = {}): VoucherFields => ({
  groupId: mechanical,
  teams: "10",
  paymentReference: "BANK-2026-1187",
  paidOn: "2027-01-12",
  lastDay: "2027-08-31",
  ...change,
})

const create = (
  change: Partial<VoucherFields> = {},
  {
    actor = who.finance,
    dialogId = randomUUID(),
    now = NOW,
    makeCode,
  }: {
    actor?: string
    dialogId?: string
    now?: Date
    makeCode?: () => string
  } = {}
) =>
  createVoucher({
    ctx: as(actor),
    input: { ...fields(change), dialogId },
    now,
    ...(makeCode && { makeCode }),
  })

const open = (voucherId: string, now = NOW) =>
  openVoucher({ ctx: as(who.finance), input: { voucherId }, now })

const stop = (voucherId: string, actor = who.finance, reason = "They asked") =>
  stopVoucher({ ctx: as(actor), input: { voucherId, reason }, now: LATER })

const move = (voucherId: string, lastDay: string, actor = who.finance) =>
  changeLastDay({ ctx: as(actor), input: { voucherId, lastDay }, now: LATER })

const linesOf = (voucherId: string) =>
  database
    .select()
    .from(voucherHistory)
    .where(eq(voucherHistory.voucherId, voucherId))
    .orderBy(asc(voucherHistory.createdAt))

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  who = {
    finance: await addPerson("Efua Sackey", "finance@imhogen.example"),
    staff: await addPerson("Ama Owusu", "ops@imhogen.example"),
    contact: await addPerson("Akua Sarpong", "akua@uni.example", "lecturer"),
    otherContact: await addPerson("Yaw Mensah", "yaw@uni.example", "lecturer"),
    associationContact: await addPerson("Kofi Asante", "kofi@uni.example"),
    student: await addPerson("Kwaku Boateng", "kwaku@uni.example", "student"),
    supervisor: await addPerson("K. Bonsu", "bonsu@uni.example", "lecturer"),
  }

  await addStaff(database, "finance@imhogen.example", "Finance")
  await addStaff(database, "ops@imhogen.example")

  const [made] = await database
    .insert(projects)
    .values({ name: "Peeler", requestId: "peeler", serviceTrack: "AC-PD" })
    .returning()

  project = made!.id
  await database.insert(personProjectRoles).values([
    { personId: who.student, projectId: project, role: "PL" },
    { personId: who.supervisor, projectId: project, role: "SUP" },
  ])

  const department = (name: "Mechanical" | "Agricultural") =>
    addGroup({
      ctx: as(who.staff),
      input: {
        kind: "department",
        university: KNUST,
        department: name,
        emailDomains: "uni.example",
      },
    })

  mechanical = (await department("Mechanical")).id
  association = (
    await addGroup({
      ctx: as(who.staff),
      input: { kind: "association", name: "MechEng" },
    })
  ).id

  for (const [groupId, email, position] of [
    [mechanical, "akua@uni.example", "department_contact"],
    [
      (await department("Agricultural")).id,
      "yaw@uni.example",
      "department_contact",
    ],
    [association, "kofi@uni.example", "association_admin"],
  ] as const) {
    await addContact({
      ctx: { ...as(who.staff), transport: createFakeTransport() },
      input: {
        groupId,
        email,
        position,
        name: "Their Name",
        howChecked: "Called the office",
      },
    })
  }
})

afterAll(async () => {
  await database.pool.end()
})

describe("who may", () => {
  it("nobody but finance staff reads or changes anything", async () => {
    const { id: voucherId } = await create()

    const [before] = await database.select().from(vouchers)
    const others = Object.values(who).filter((id) => id !== who.finance)

    for (const actor of others) {
      const ctx = as(actor)

      for (const refused of [
        () => listVouchers({ ctx, input: { search: "" } }),
        () => listDepartments({ ctx }),
        () => openVoucher({ ctx, input: { voucherId } }),
        () => create({}, { actor }),
        () => move(voucherId, "2027-12-31", actor),
        () => stop(voucherId, actor),
      ]) {
        await expect(refused()).rejects.toMatchObject(NOT_FOUND)
      }
    }

    expect(await database.select().from(vouchers)).toEqual([before])
    expect(await linesOf(voucherId)).toHaveLength(1)
  })

  it("finance staff see no project, group or contact's box", async () => {
    const ctx = as(who.finance)

    await create()

    for (const refused of [
      () => openProject({ ctx, input: { projectId: project } }),
      () => listGroups({ ctx, input: { search: "" } }),
      () => openGroup({ ctx, input: { groupId: mechanical } }),
      () => listContactVouchers({ ctx, input: { groupId: mechanical } }),
    ]) {
      await expect(refused()).rejects.toMatchObject({ code: "NOT_FOUND" })
    }
  })

  it("somebody who is both sees both", async () => {
    await addStaff(database, "ops@imhogen.example", "Finance")

    const ctx = as(who.staff)

    expect(await listVouchers({ ctx, input: { search: "" } })).toEqual([])
    expect(
      (await listGroups({ ctx, input: { search: "" } })).departments
    ).toHaveLength(2)
    expect(await startPathOf(ctx)).toBe("/supervisors")
  })
})

describe("finance staff's account", () => {
  it("needs no set-up and no workspace, and starts on Vouchers", async () => {
    const ctx = as(who.finance)

    expect(await isSetUp({ ctx })).toBe(true)
    expect(
      await createFirstWorkspace({ ctx, input: { workspaceName: "Mine" } })
    ).toBeUndefined()
    expect(await startPathOf(ctx)).toBe("/finance/vouchers")
    expect(await startPathOf(as(who.contact))).toBe("/supervisors")
    expect(await startPathOf(as(who.student))).toBe("/projects")
  })

  it("starts on their projects once they are on one", async () => {
    await database.insert(personProjectRoles).values({
      personId: who.finance,
      projectId: project,
      role: "Observer",
    })

    expect(await startPathOf(as(who.finance))).toBe("/projects")
  })

  it("never becomes a student's", async () => {
    await expect(
      setUpAccount({
        ctx: as(who.finance),
        input: {
          persona: "student",
          phone: "+233 24 555 1234",
          university: KNUST,
          department: "Mechanical",
          workspaceName: "Mine",
        },
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    expect(
      await database
        .select()
        .from(personProfiles)
        .where(eq(personProfiles.personId, who.finance))
    ).toEqual([])
  })
})

describe("creating a voucher", () => {
  it("stores the amount, makes a code and writes the first line", async () => {
    const { id } = await create({ teams: "24" })
    const voucher = await open(id)

    expect(voucher).toMatchObject({
      department: "Mechanical, KNUST",
      teams: 24,
      amountPesewas: 360_000,
      paymentReference: "BANK-2026-1187",
      paidOn: "2027-01-12",
      lastDay: "2027-08-31",
      createdByName: "Efua Sackey",
      createdAt: NOW,
      state: "active",
      history: [{ action: "created", who: "Efua Sackey", createdAt: NOW }],
    })
    expect(voucher.code).toMatch(/^[A-HJKMNP-Z2-9]{12}$/)
  })

  it("makes one when it is sent twice, also at the same moment", async () => {
    const dialogId = randomUUID()
    const sent = () => create({}, { dialogId })
    const [first, second] = await Promise.all([sent(), sent()])

    expect(second).toEqual(first)
    expect(await sent()).toEqual(first)
    expect(await database.select().from(vouchers)).toHaveLength(1)
    expect(await linesOf(first.id)).toHaveLength(1)
  })

  it("is the same one when a colleague moved the last day before it was sent again", async () => {
    const dialogId = randomUUID()
    const first = await create({}, { dialogId })

    await move(first.id, "2027-10-31")
    await changeLastDay({
      ctx: as(who.finance),
      input: { voucherId: first.id, lastDay: "2027-12-31" },
      now: new Date(LATER.getTime() + 60_000),
    })

    expect(await create({}, { dialogId })).toEqual(first)
    // With the day it has now, the answers are not those of the first time.
    await expect(
      create({ lastDay: "2027-12-31" }, { dialogId })
    ).rejects.toMatchObject({ code: "INVALID_STATE" })
  })

  it("does not pass off the first as another with other answers", async () => {
    const dialogId = randomUUID()

    await create({}, { dialogId })
    await expect(create({ teams: "24" }, { dialogId })).rejects.toMatchObject({
      code: "INVALID_STATE",
    })
    expect(await database.select().from(vouchers)).toHaveLength(1)
  })

  it("makes another code when one is taken", async () => {
    const codes = [CODE, CODE, "HW3N8TBC6PYE"]
    const makeCode = () => codes.shift()!

    await create({}, { makeCode })

    const { id } = await create({}, { makeCode })

    expect((await open(id)).code).toBe("HW3N8TBC6PYE")
  })

  it("is refused with the words of the field, on the server too", async () => {
    for (const [change, field, message] of [
      [{ teams: "9" }, "teams", "A voucher is for at least 10 teams."],
      [{ teams: "501" }, "teams", "A voucher is for at most 500 teams."],
      [{ paidOn: "2027-01-13" }, "paidOn", "Pick today or an earlier day."],
      [{ lastDay: "2027-01-12" }, "lastDay", "Pick a day after today."],
      [{ lastDay: "2029-01-13" }, "lastDay", "Pick a day within two years."],
      [{ groupId: association }, "groupId", "Choose the department."],
      [{ groupId: randomUUID() }, "groupId", "Choose the department."],
    ] as const) {
      await expect(create(change)).rejects.toMatchObject({
        message,
        code: "INVALID_INPUT",
        cause: { issues: [{ message, path: [field] }] },
      })
    }

    expect(await database.select().from(vouchers)).toEqual([])
  })

  it("offers every department and no association", async () => {
    expect(
      (await listDepartments({ ctx: as(who.finance) })).map(({ name }) => name)
    ).toEqual(["Agricultural, KNUST", "Mechanical, KNUST"])
  })
})

describe("changing the last day", () => {
  it("writes a line, and makes an expired voucher active again", async () => {
    const { id } = await create({ lastDay: "2027-01-31" })

    expect((await open(id, LATER)).state).toBe("expired")
    await move(id, "2027-12-31")

    const voucher = await open(id, LATER)

    expect(voucher).toMatchObject({ state: "active", lastDay: "2027-12-31" })
    expect(voucher.history).toMatchObject([
      {
        action: "last_day_changed",
        oldLastDay: "2027-01-31",
        newLastDay: "2027-12-31",
      },
      { action: "created" },
    ])
  })

  it("to the same day leaves no line", async () => {
    const { id } = await create()

    await move(id, "2027-08-31")
    expect(await linesOf(id)).toHaveLength(1)
  })

  it("is refused for a day that is not ahead, or too far", async () => {
    const { id } = await create()

    for (const [day, message] of [
      ["2027-02-01", "Pick a day after today."],
      ["2029-02-02", "Pick a day within two years."],
    ] as const) {
      await expect(move(id, day)).rejects.toMatchObject({ message })
    }

    expect((await open(id)).lastDay).toBe("2027-08-31")
    expect(await linesOf(id)).toHaveLength(1)
  })
})

describe("stopping a voucher", () => {
  it("keeps who, when and why, and ends every change", async () => {
    const { id } = await create()

    await stop(id)

    const voucher = await open(id, LATER)

    expect(voucher).toMatchObject({
      state: "stopped",
      stoppedBy: who.finance,
      stoppedAt: LATER,
      stopReason: "They asked",
    })
    expect(voucher.history).toMatchObject([
      { action: "stopped", reason: "They asked" },
      { action: "created" },
    ])
    await expect(stop(id)).rejects.toMatchObject(STOPPED)
    await expect(move(id, "2027-12-31")).rejects.toMatchObject(STOPPED)
    expect(await linesOf(id)).toHaveLength(2)
  })

  it("needs a reason", async () => {
    const { id } = await create()

    await expect(stop(id, who.finance, "  ")).rejects.toMatchObject({
      message: "Write a reason.",
    })
    expect((await open(id)).state).toBe("active")
  })

  it("by two people at once is done once", async () => {
    const { id } = await create()
    const answers = await Promise.allSettled([stop(id), stop(id)])

    expect(answers.map(({ status }) => status).toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect(await linesOf(id)).toHaveLength(2)
  })
})

describe("the list", () => {
  it("is newest first, and is searched by department, university and code", async () => {
    const { id: older } = await create({}, { makeCode: () => CODE })

    const { id: newer } = await create(
      {},
      { now: LATER, makeCode: () => "HW3N8TBC6PYE" }
    )

    const found = async (search: string) =>
      (await listVouchers({ ctx: as(who.finance), input: { search } })).map(
        ({ id }) => id
      )

    expect(await found("")).toEqual([newer, older])
    expect(await found("mechanical")).toEqual([newer, older])
    expect(await found("kwame nkrumah")).toEqual([newer, older])
    expect(await found("k7qw 4mzt9rxa")).toEqual([older])
    expect(await found("hw3n-8t")).toEqual([newer])
    expect(await found("agricultural")).toEqual([])
  })

  it("has no page for another address", async () => {
    for (const id of ["nothing", randomUUID()]) {
      await expect(open(id)).rejects.toMatchObject(NOT_FOUND)
      await expect(stop(id)).rejects.toMatchObject(NOT_FOUND)
    }
  })
})

describe("the box on a department's page", () => {
  const box = (actor: string, now = NOW) =>
    listContactVouchers({ ctx: as(actor), input: { groupId: mechanical }, now })

  it("has the active codes for its contact, and nothing of the payment", async () => {
    const { id } = await create({}, { makeCode: () => CODE })
    const { id: stopped } = await create()

    await create({ lastDay: "2027-01-31" })
    await stop(stopped)

    expect(await box(who.contact, LATER)).toEqual([
      { id, code: CODE, teams: 10, used: 0, lastDay: "2027-08-31" },
    ])
    expect(
      await box(who.contact, new Date("2027-08-31T23:59:59Z"))
    ).toHaveLength(1)
    expect(await box(who.contact, new Date("2027-09-01T00:00:00Z"))).toEqual([])
  })

  it("is empty for IMHOGEN's staff, and not found for everyone else", async () => {
    await create()

    expect(await box(who.staff)).toEqual([])

    for (const actor of [
      who.otherContact,
      who.associationContact,
      who.student,
      who.supervisor,
    ]) {
      await expect(box(actor)).rejects.toMatchObject(NOT_FOUND)
    }
  })
})

describe("the database", () => {
  const raw = (change: Partial<typeof vouchers.$inferInsert>) =>
    database.insert(vouchers).values({
      dialogId: randomUUID(),
      code: CODE,
      groupId: mechanical,
      teams: 10,
      amountPesewas: 150_000,
      paymentReference: "BANK-1",
      paidOn: "2027-01-12",
      lastDay: "2027-08-31",
      createdBy: who.finance,
      ...change,
    })

  const says = (text: string) => ({
    cause: { message: expect.stringContaining(text) },
  })

  it("refuses 9 teams, a code twice and a group that is no department", async () => {
    await raw({})
    await expect(raw({ code: "HW3N8TBC6PYE", teams: 9 })).rejects.toMatchObject(
      says("vouchers_teams")
    )

    await expect(raw({})).rejects.toMatchObject(says("vouchers_code_unique"))
    await expect(
      raw({ code: "HW3N8TBC6PYE", groupId: association })
    ).rejects.toMatchObject(says("only for a department"))
  })

  it("keeps what was paid for, and a stopped voucher as it is", async () => {
    const { id } = await create()

    const set = (change: Partial<typeof vouchers.$inferInsert>) =>
      database.update(vouchers).set(change).where(eq(vouchers.id, id))

    for (const change of [
      { teams: 20 },
      { code: "HW3N8TBC6PYE" },
      { amountPesewas: 1 },
      { paymentReference: "OTHER" },
    ]) {
      await expect(set(change)).rejects.toMatchObject(
        says("change only their last day")
      )
    }

    await stop(id)
    await expect(
      set({ stoppedAt: null, stoppedBy: null, stopReason: null })
    ).rejects.toMatchObject(says("until they are stopped"))
    await expect(
      database.delete(vouchers).where(eq(vouchers.id, id))
    ).rejects.toMatchObject(says("cannot be deleted"))
  })
})
