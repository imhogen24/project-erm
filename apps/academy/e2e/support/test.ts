import {
  test as base,
  type Browser,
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

const ready = new WeakSet<Page>()

async function untilHydrated(page: Page, response: Response | null) {
  // A file, such as a PDF, has no React to wait for.
  const html = response?.headers()["content-type"]?.includes("text/html")

  if (html) {
    await page.locator(HYDRATED).waitFor({ state: "attached" })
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

  page.goto = async (...args) => untilHydrated(page, await goto(...args))
  page.reload = async (...args) => untilHydrated(page, await reload(...args))

  return page
}

// Tests open pages from the browser as well as through the page fixture, so
// both are covered.
export const test = base.extend<object, { browser: Browser }>({
  browser: [
    async ({ browser }, provide) => {
      const newContext = browser.newContext.bind(browser)
      const newPage = browser.newPage.bind(browser)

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
  page: async ({ page }, provide) => {
    await provide(waitsForHydration(page))
  },
})
