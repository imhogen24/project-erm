import { expect, type Locator, type Page } from "./test"

// What stands around every page: the bar at the top, the tabs under it, the phases at the
// left, and whatever menu of theirs is open over the page. Where you are is left out, as its
// links have the names of the places too.
export const frame = (page: Page) =>
  page.locator(
    ".look-bar > :not(.look-bar-where), .look-view, .look-tree, .look-menu"
  )

// The places as tabs, with More at their end.
export const tabs = (page: Page) =>
  page.locator(".look-view").getByRole("navigation", { name: "Main" })

// The phases beside the page, from 1280px and not folded away.
export const tree = (page: Page) => page.locator(".look-tree")

// The slim column of rings the tree folds away into.
export const strip = (page: Page) => page.locator(".look-strip")

// Where you are, in the bar.
export const place = (page: Page) =>
  page.getByRole("navigation", { name: "Where you are" })

// What the bar says about saving, while a screen with a form is open.
export const saving = (page: Page) =>
  page.getByRole("status", { name: "Saving", exact: true, includeHidden: true })

// It is there once the last change of a screen is kept.
export const saved = (page: Page) => saving(page).getByText(/^Saved /)

const moreButton = (page: Page) => page.locator("[data-more]")

// Opens More, the last of the tabs, and gives what is in it.
export async function openMore(page: Page) {
  const more = page.getByRole("dialog", { name: "More" })

  if (!(await more.isVisible())) {
    await moreButton(page).click()
  }

  await expect(more).toBeVisible()

  return more
}

// Opens what stands behind the person at the end of the bar, and gives it.
export async function openPerson(page: Page) {
  const you = page.getByRole("dialog", { name: "You" })

  if (!(await you.isVisible())) {
    await page.getByRole("button", { name: /^Signed in as / }).click()
  }

  await expect(you).toBeVisible()

  return you
}

export async function signOut(page: Page) {
  const you = await openPerson(page)

  await you.getByRole("button", { name: "Sign out" }).click()
}

// The link of a place, wherever it stands: a tab, or behind More, which it opens for it.
export async function linkTo(page: Page, name: string) {
  // By its name alone, as what waits behind it is read out after that.
  const named = page.locator(".truncate", {
    hasText: new RegExp(`^${name}$`),
  })

  const tab = tabs(page).getByRole("link").filter({ has: named })

  await expect(tabs(page)).toBeVisible()

  return (await tab.isVisible())
    ? tab
    : (await openMore(page)).getByRole("link").filter({ has: named })
}

// Every place somebody has, in order: the tabs, then what stands behind More.
export async function placesOf(page: Page) {
  const names = (links: Locator) =>
    links.evaluateAll((all) =>
      all.map((link) => link.querySelector(".truncate")!.textContent)
    )

  const shown = await names(tabs(page).getByRole("link"))

  if (!(await moreButton(page).isVisible())) {
    return shown
  }

  const rest = await names((await openMore(page)).getByRole("link"))

  await page.keyboard.press("Escape")

  return [...shown, ...rest]
}
