import { personCompanyRoles } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { pageRatings, rateLimits } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { people } from "@/db/schema"

import { ratePage } from "./rate-page"
import { readPageRatings } from "./read-ratings"

const database = createTestDatabase()

const NOW = new Date("2027-06-30T10:00:00Z")

const MINUTE_MS = 60 * 1000

const DAY_MS = 24 * 60 * MINUTE_MS

const CAMPUS = "203.0.113.7"

const PAGE = "/faq"

const after = (ms: number) => new Date(NOW.getTime() + ms)

const rate = ({
  answer = "helpful",
  page = PAGE,
  address,
  now = NOW,
}: {
  answer?: unknown
  page?: unknown
  address?: string
  now?: Date
} = {}) =>
  ratePage(database, {
    input: { page, answer },
    address,
    secret: "a-secret",
    now,
  })

const rateTimes = (times: number, from: Parameters<typeof rate>[0]) =>
  Promise.all(Array.from({ length: times }, () => rate(from)))

const counted = async () =>
  (await database.select().from(pageRatings)).reduce(
    (sum, { count }) => sum + count,
    0
  )

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

describe("an answer", () => {
  it("is counted for its page, day and answer, and two at once are two", async () => {
    expect(await rateTimes(2, {})).toEqual(["thanked", "thanked"])
    await rate({ answer: "partly_helpful" })
    await rate({ now: after(DAY_MS) })

    const rows = await database.select().from(pageRatings)

    expect(rows).toHaveLength(3)
    expect(rows).toEqual(
      expect.arrayContaining([
        { page: PAGE, day: "2027-06-30", answer: "helpful", count: 2 },
        { page: PAGE, day: "2027-06-30", answer: "partly_helpful", count: 1 },
        { page: PAGE, day: "2027-07-01", answer: "helpful", count: 1 },
      ])
    )
  })

  it("that is none of the three, or about another page, counts nothing", async () => {
    for (const wrong of [
      { answer: "very_helpful" },
      { answer: null },
      { page: "/plans" },
      { page: "/faq/" },
      { page: null },
    ]) {
      expect(await rate({ address: CAMPUS, ...wrong })).toBe("failed")
    }

    expect(await counted()).toBe(0)
    expect(await database.select().from(rateLimits)).toEqual([])
  })
})

describe("the limit", () => {
  it("refuses the 31st answer from one address within 10 minutes, and no other address", async () => {
    const answers = await rateTimes(31, { address: CAMPUS })

    expect(answers.filter((each) => each === "thanked")).toHaveLength(30)
    expect(answers.filter((each) => each === "too_many")).toHaveLength(1)
    expect(await counted()).toBe(30)

    const almost = after(10 * MINUTE_MS - 1)

    expect(await rate({ address: CAMPUS, now: almost })).toBe("too_many")
    expect(await counted()).toBe(30)
    expect(await rate({ address: "198.51.100.9", now: almost })).toBe("thanked")
    expect(await rate({ address: CAMPUS, now: after(10 * MINUTE_MS) })).toBe(
      "thanked"
    )
    expect(await counted()).toBe(32)
  })

  it("is not there where no host names the address", async () => {
    expect(new Set(await rateTimes(31, {}))).toEqual(new Set(["thanked"]))
    expect(await database.select().from(rateLimits)).toEqual([])
  })

  it("keeps no address, and another code for it the next day", async () => {
    await rate({ address: CAMPUS })
    await rate({ address: CAMPUS, now: after(DAY_MS - 1) })

    const rows = await database.select().from(rateLimits)

    expect(new Set(rows.map(({ key }) => key)).size).toBe(2)

    for (const { key } of rows) {
      expect(key).toMatch(/^page-rating:[0-9a-f]{64}$/)
    }

    expect(JSON.stringify(rows)).not.toContain(CAMPUS)
  })

  it("deletes its own rows older than a day with the next new one, and none of signing in", async () => {
    const signIn = {
      key: `${CAMPUS}|/reset-password`,
      count: 1,
      lastRequest: NOW.getTime(),
    }

    await database.insert(rateLimits).values(signIn)
    await rate({ address: CAMPUS })
    await rate({ address: "198.51.100.9", now: after(DAY_MS + 1) })

    const rows = await database.select().from(rateLimits)

    expect(rows).toHaveLength(2)
    expect(rows.map(({ lastRequest }) => lastRequest).toSorted()).toEqual([
      NOW.getTime(),
      NOW.getTime() + DAY_MS + 1,
    ])
    expect(rows.map(({ key }) => key)).toContain(signIn.key)
  })
})

describe("what staff read", () => {
  async function person(role?: "IMHOGEN" | "Finance") {
    const [made] = await database
      .insert(people)
      .values({ name: "Ama Owusu", email: `${role ?? "none"}@x.example` })
      .returning({ id: people.id })

    if (role) {
      await database
        .insert(personCompanyRoles)
        .values({ personId: made!.id, role })
    }

    return (now = NOW) =>
      readPageRatings({
        ctx: { database, actor: made!.id },
        input: { page: PAGE },
        now,
      })
  }

  it("is each answer in the last 30 days and in all, once there is one", async () => {
    const read = await person("IMHOGEN")

    expect(await read()).toEqual([])

    await rate({ now: new Date("2027-05-31T23:59:59Z") })
    await rate({ now: new Date("2027-06-01T00:00:00Z") })
    await rate()
    await rate({ answer: "unhelpful", now: new Date("2027-01-01T00:00:00Z") })

    expect(await read()).toEqual([
      { answer: "helpful", last30Days: 2, inAll: 3 },
      { answer: "partly_helpful", last30Days: 0, inAll: 0 },
      { answer: "unhelpful", last30Days: 0, inAll: 1 },
    ])
  })

  it("is not there for finance staff or for anybody else", async () => {
    await rate()

    for (const read of [await person("Finance"), await person()]) {
      await expect(read()).rejects.toThrow("not found")
    }
  })
})
