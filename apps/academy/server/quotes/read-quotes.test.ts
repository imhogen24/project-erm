import { randomUUID } from "node:crypto"

import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  appFeedback,
  people,
  personCompanyRoles,
  personProfiles,
  portfolios,
} from "@/db/schema"
import type { FeedbackForm } from "@/lib/app-feedback"
import { publishQuote, takeQuoteOff } from "@/server/app-feedback/publish-quote"
import { takeQuoteBack } from "@/server/app-feedback/quote-permission"
import { sendFeedback } from "@/server/app-feedback/send-feedback"
import { createWorld, NOW, type People } from "@/server/projects/testing"

import {
  isAnyQuotePublished,
  pathWithoutQuotes,
  readPublicQuotes,
} from "./read-quotes"

const world = createWorld()

const { database, ctx } = world

const CODE = "abcdefgh2345"

const WORDS = "The checks showed us two missing loads."

const TO_IMPROVE = "The parts list is hard to read on a phone."

let who: People

let projectId: string

const hasQuotes = true

async function allowed(form: Partial<FeedbackForm> = {}, now = NOW) {
  const { id } = await sendFeedback({
    ctx: ctx(who.kwaku),
    input: {
      formId: randomUUID(),
      role: "student",
      projectId,
      groupId: "",
      part: "product_design",
      phase: "",
      rating: "2",
      worksWell: `${WORDS} We fixed them.`,
      toImprove: TO_IMPROVE,
      fileId: "",
      allowsQuote: true,
      ...form,
    },
    hasQuotes,
    now,
  })

  return id
}

const publish = (feedbackId: string, quote = WORDS, now = NOW) =>
  publishQuote({
    ctx: ctx(who.ama),
    input: { feedbackId, quote },
    hasQuotes,
    now,
  })

beforeEach(async () => {
  who = await world.setUp()
  projectId = await world.start(who.kwaku, who.workspace)
  await world.makeReady(projectId, who.kwaku, who.lecturer)
})

afterAll(async () => {
  await database.pool.end()
})

describe("what the public reads", () => {
  it("is the words, the role, the institution, the part and the shared portfolio page, and nothing else", async () => {
    await publish(await allowed())
    await database
      .insert(portfolios)
      .values({ projectId, code: CODE, sharedAt: NOW, sharedBy: who.kwaku })

    const quotes = await readPublicQuotes(database)

    expect(Object.keys(quotes[0]!).toSorted()).toEqual([
      "institution",
      "part",
      "portfolioHref",
      "quote",
      "role",
    ])
    expect(quotes).toEqual([
      {
        quote: `${WORDS}…`,
        role: "Student",
        institution:
          "Mechanical at KNUST — Kwame Nkrumah Univ. of Science & Tech",
        part: "Product design",
        portfolioHref: `/p/${CODE}`,
      },
    ])

    const said = JSON.stringify(quotes)
    const everyone = await database.select().from(people)

    for (const hidden of [
      projectId,
      TO_IMPROVE,
      ...everyone.flatMap(({ id, name, email }) => [id, name, email]),
    ]) {
      expect(said).not.toContain(hidden)
    }
  })

  it("leads to the portfolio page only while the team shares it", async () => {
    await publish(await allowed())

    const hrefs = async () =>
      (await readPublicQuotes(database)).map((quote) => quote.portfolioHref)

    expect(await hrefs()).toEqual([undefined])
    await database.insert(portfolios).values({ projectId, code: CODE })
    expect(await hrefs()).toEqual([undefined])
    await database
      .update(portfolios)
      .set({ sharedAt: NOW, sharedBy: who.kwaku })
    expect(await hrefs()).toEqual([`/p/${CODE}`])
    await database.update(portfolios).set({ sharedAt: null, sharedBy: null })
    expect(await hrefs()).toEqual([undefined])
  })

  it("leaves out an institution nobody proved, and Getting started", async () => {
    const id = await allowed({ part: "getting_started" })

    await publish(id)
    await database
      .update(appFeedback)
      .set({ quoteInstitution: null })
      .where(eq(appFeedback.id, id))

    expect(await readPublicQuotes(database)).toEqual([
      { quote: `${WORDS}…`, role: "Student" },
    ])
  })

  it("has the quote that was published last first", async () => {
    const later = new Date(NOW.getTime() + 60_000)
    const [older, newer] = [await allowed(), await allowed()]

    await publish(newer, "We fixed them.", NOW)
    await publish(older, WORDS, later)

    expect(
      (await readPublicQuotes(database)).map(({ quote }) => quote)
    ).toEqual([`${WORDS}…`, "…We fixed them."])
  })
})

it("gives no quote without a permission or without a publication", async () => {
  const isThere = async () => {
    const quotes = await readPublicQuotes(database)
    const isAny = await isAnyQuotePublished(database)

    expect(isAny).toBe(quotes.length > 0)

    return isAny
  }

  await allowed({ allowsQuote: false })
  expect(await isThere()).toBe(false)

  const feedbackId = await allowed()

  expect(await isThere()).toBe(false)
  await publish(feedbackId)
  expect(await isThere()).toBe(true)
  await takeQuoteOff({
    ctx: ctx(who.ama),
    input: { feedbackId },
    hasQuotes,
  })
  expect(await isThere()).toBe(false)
  await publish(feedbackId)
  await takeQuoteBack({
    ctx: ctx(who.kwaku),
    input: { feedbackId },
    hasQuotes,
  })
  expect(await isThere()).toBe(false)
})

it("sends each person on to the page about feedback that is theirs, while there is no quote", async () => {
  const finance = await world.addPerson("Efua", "finance@imhogen.example")
  const nobody = await world.addPerson("Yaw", "yaw@x.example")

  await database
    .insert(personCompanyRoles)
    .values({ personId: finance, role: "Finance" })
  // Somebody who has not finished Set up your account, whatever the world gave them.
  await database
    .delete(personProfiles)
    .where(eq(personProfiles.personId, nobody))
  await database
    .delete(personProfiles)
    .where(eq(personProfiles.personId, finance))
  await database
    .delete(personProfiles)
    .where(eq(personProfiles.personId, who.ama))

  expect(await pathWithoutQuotes(database, who.kwaku)).toBe("/feedback/give")
  expect(await pathWithoutQuotes(database, who.lecturer)).toBe("/feedback/give")
  expect(await pathWithoutQuotes(database, nobody)).toBe("/welcome")
  expect(await pathWithoutQuotes(database, who.ama)).toBe("/feedback/received")
  expect(await pathWithoutQuotes(database, finance)).toBeUndefined()

  // One person may be both, and then reads what was received.
  await database
    .insert(personCompanyRoles)
    .values({ personId: finance, role: "IMHOGEN" })
  expect(await pathWithoutQuotes(database, finance)).toBe("/feedback/received")
})
