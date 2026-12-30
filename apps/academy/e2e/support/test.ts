import {
  expect,
  test as base,
  type Browser,
  type BrowserContext,
  type Page,
  type Response,
} from "@playwright/test"

export * from "@playwright/test"

// A page drops a click or a keystroke until React has hydrated it, and on a
// CI machine that can be seconds after the network goes quiet: Approve did
// nothing, or a typed time was cleared before it was saved. The root layout
// marks the page once it is hydrated (packages/ui/src/components/hydration-mark.tsx), so
// every page load in a test waits for the mark before the test goes on.
const HYDRATED = "html[data-hydrated]"

// A page in two parts (components/look/streamed.tsx) has its second one a moment later. Until
// React has put it in its place, its words are on the page twice, once in a hidden block.
const ARRIVING = '.look-skeleton, div[hidden][id^="S:"]'

const ready = new WeakSet<Page>()

type Look = "light" | "dark"

const isLook = (scheme: unknown): scheme is Look =>
  scheme === "light" || scheme === "dark"

// Academy opens dark whatever the device prefers, so a test in a colour scheme stores that
// choice, as the button Light or dark mode does. Otherwise it would test dark twice. A test
// that asks for nothing has Playwright's device, which prefers light, and so the stored
// choice of light: it tests what it did before Academy opened dark. The configuration gives
// no colour scheme for that reason.
const stores = (context: BrowserContext | Page, look: Look) =>
  context.addInitScript((chosen) => {
    if (localStorage.getItem("theme") === null) {
      localStorage.setItem("theme", chosen)
    }
  }, look)

// The same on a page that is open: next-themes follows the choice made in another tab.
const choose = (page: Page, look: Look) =>
  // Before the first page there is nowhere to store it.
  page.url().startsWith("http") ? store(page, look) : stores(page, look)

const store = (page: Page, look: Look) =>
  page.evaluate((chosen) => {
    localStorage.setItem("theme", chosen)
    window.dispatchEvent(
      new StorageEvent("storage", { key: "theme", newValue: chosen })
    )
  }, look)

async function untilHydrated(page: Page, response: Response | null) {
  // A file, such as a PDF, has no React to wait for.
  const html = response?.headers()["content-type"]?.includes("text/html")

  if (html) {
    await page.locator(HYDRATED).waitFor({ state: "attached" })
    await expect(page.locator(ARRIVING)).toHaveCount(0, { timeout: 30_000 })
  }

  return response
}

function waitsForHydration(page: Page) {
  if (ready.has(page)) {
    return page
  }

  ready.add(page)

  const goto = page.goto.bind(page)
  const reload = page.reload.bind(page)

  const emulateMedia = page.emulateMedia.bind(page)

  page.emulateMedia = async (options) => {
    await emulateMedia(options)

    if (isLook(options?.colorScheme)) {
      await choose(page, options.colorScheme)
    }
  }

  page.goto = async (...args) => untilHydrated(page, await goto(...args))
  page.reload = async (...args) => untilHydrated(page, await reload(...args))

  return page
}

const plainContexts = new WeakMap<Browser, Browser["newContext"]>()

// A device that prefers a look and a person who never chose one.
export async function onDevice(browser: Browser, colorScheme: Look) {
  const context = await plainContexts.get(browser)!({ colorScheme })

  context.on("page", waitsForHydration)

  return context
}

// Tests open pages from the browser as well as through the page fixture, so
// both are covered.
export const test = base.extend<object, { browser: Browser }>({
  browser: [
    async ({ browser }, provide) => {
      const newContext = browser.newContext.bind(browser)
      const newPage = browser.newPage.bind(browser)

      plainContexts.set(browser, newContext)

      browser.newContext = async (...args) => {
        const context = await newContext(...args)

        context.on("page", waitsForHydration)

        return context
      }

      browser.newPage = async (...args) =>
        waitsForHydration(await newPage(...args))

      await provide(browser)
    },
    { scope: "worker" },
  ],
  context: async ({ context, colorScheme }, provide) => {
    if (isLook(colorScheme)) {
      await stores(context, colorScheme)
    }

    await provide(context)
  },
  page: async ({ page }, provide) => {
    await provide(waitsForHydration(page))
  },
})
