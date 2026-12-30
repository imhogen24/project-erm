import { makeSubmittedPhase, signIn } from "./support/data"
import { expect, test, type Page } from "./support/test"

// The small moment of a decision: the supervisor lands on Phases to review, and the ring of
// the phase they just decided closes there, once.

// Every ring that is drawn for the decision, one after the other, from the moment it is
// there. The page writes them on itself.
const watchRing = (page: Page) =>
  page.evaluate(() => {
    const seen: string[] = []

    const look = () => {
      const ring = document
        .querySelector("[data-just-decided] .look-ring")
        ?.getAttribute("data-ring")

      if (ring && seen.at(-1) !== ring) {
        seen.push(ring)
        document.documentElement.dataset.seenRings = seen.join(" ")
      }

      requestAnimationFrame(look)
    }

    look()
  })

const expectSeen = (page: Page, rings: string) =>
  expect(page.locator("html")).toHaveAttribute("data-seen-rings", rings)

const decided = (page: Page) => page.locator("[data-just-decided]")

const inList = (page: Page, title: string) =>
  page
    .getByRole("table", { name: "Decided" })
    .getByRole("row")
    .filter({ hasText: title })
    .locator(".look-state .look-ring")
    .first()

async function decide(
  page: Page,
  project: { path: string },
  way: "Approve" | "Send back"
) {
  await page.goto(`${project.path}/phases/02A`)
  await watchRing(page)
  await page.getByRole("button", { name: way, exact: true }).click()

  const asks = page.getByRole("dialog").or(page.getByRole("alertdialog"))

  if (way === "Send back") {
    await asks.getByLabel("What needs changing?").fill("Compare a motor.")
  }

  await asks.getByRole("button", { name: way, exact: true }).click()
  await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })
}

for (const [way, word, ring] of [
  ["Approve", "Approved", "approved"],
  ["Send back", "Sent back", "sent_back"],
] as const) {
  test(`after ${way} the ring of the phase turns once from waiting to ${word}`, async ({
    page,
  }) => {
    const { project, supervisor } = await makeSubmittedPhase()

    await signIn(page, supervisor.email)
    await decide(page, project, way)

    await expect(decided(page)).toHaveText(
      `P1 Brief and specifications, ${word}`
    )
    await expect(decided(page).locator(".look-ring")).toHaveAttribute(
      "data-ring",
      ring
    )
    await expect(inList(page, project.title)).toHaveAttribute("data-ring", ring)

    await expectSeen(page, `waiting ${ring}`)

    // How long it takes to close.
    const [takes] = await decided(page)
      .locator(".look-ring-disc")
      .evaluate((disc) =>
        getComputedStyle(disc)
          .transitionDuration.split(", ")
          .map((time) => parseFloat(time) * 1000)
      )

    expect(takes).toBeGreaterThanOrEqual(150)
    expect(takes).toBeLessThanOrEqual(200)

    // Only this once: a page that is loaded again shows it closed in the list.
    await page.reload()
    await expect(inList(page, project.title)).toHaveAttribute("data-ring", ring)
    await expect(decided(page)).toHaveCount(0)
  })
}

test("with reduced movement the ring is simply closed", async ({ page }) => {
  const { project, supervisor } = await makeSubmittedPhase()

  await page.emulateMedia({ reducedMotion: "reduce" })
  await signIn(page, supervisor.email)
  await decide(page, project, "Approve")

  await expect(decided(page)).toHaveText(
    "P1 Brief and specifications, Approved"
  )
  await expectSeen(page, "approved")
})
