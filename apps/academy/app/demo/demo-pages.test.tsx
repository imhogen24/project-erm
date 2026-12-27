import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime"
import {
  PathnameContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime"
import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import DemoOverviewPage from "@/app/demo/page"
import DemoPhasePage from "@/app/demo/phases/[workbook]/page"
import DemoToolPage from "@/app/demo/tools/[toolId]/page"
import { DEMO_TOOL_IDS } from "@/lib/demo-project"
import { withDatabase } from "@/server/database"

const nothing = () => undefined

const router = {
  back: nothing,
  forward: nothing,
  refresh: nothing,
  push: nothing,
  replace: nothing,
  prefetch: nothing,
}

const throwingDatabase = () => {
  throw new Error("Database must not be read on demo pages")
}

function render(pathname: string, node: ReactNode) {
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={router}>
      <PathnameContext.Provider value={pathname}>
        <SearchParamsContext.Provider value={new URLSearchParams()}>
          {node}
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  )
}

describe("every demo page draws with a database that throws on any use", () => {
  it("draws the overview page without touching the database", async () => {
    await withDatabase(throwingDatabase, () => {
      const html = render("/demo", DemoOverviewPage())

      expect(html).toContain("Automated Cassava Peeler &amp; Grater Prototype")
      expect(html).toContain("Product design")
      expect(html).toContain("Sample project")
      expect(html).toContain("Kwaku Boateng")
      expect(html).toContain("Dr. K. Mensah-Bonsu")
      expect(html).toContain("Start a design project")
      expect(html).toContain('href="/sign-up?as=student"')
      expect(html).toContain('href="/sign-in"')
      expect(html).not.toContain("/projects/")
      expect(html).not.toContain("/api/files/")
    })
  })

  it("draws both open phases and answers not found for a closed one", async () => {
    await withDatabase(throwingDatabase, async () => {
      const p1 = render(
        "/demo/phases/02A",
        await DemoPhasePage({ params: Promise.resolve({ workbook: "02A" }) })
      )

      expect(p1).toContain("P1 Brief and specifications")
      expect(p1).toContain("Approved")
      expect(p1).toContain("Issued")
      expect(p1).not.toContain("/projects/")
      expect(p1).not.toContain("/api/files/")

      const p2 = render(
        "/demo/phases/02B",
        await DemoPhasePage({ params: Promise.resolve({ workbook: "02B" }) })
      )

      expect(p2).toContain("P2 Concepts")
      expect(p2).toContain("Still open: RSK-C4.")
      expect(p2).not.toContain("/projects/")
      expect(p2).not.toContain("/api/files/")

      await expect(
        DemoPhasePage({ params: Promise.resolve({ workbook: "02C" }) })
      ).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/)
    })
  })

  it("draws all 14 screens without touching the database and answers not found for an unknown screen", async () => {
    await withDatabase(throwingDatabase, async () => {
      for (const toolId of DEMO_TOOL_IDS) {
        const html = render(
          `/demo/tools/${toolId}`,
          await DemoToolPage({ params: Promise.resolve({ toolId }) })
        )

        expect(html, toolId).not.toContain("/projects/")
        expect(html, toolId).not.toContain("/api/files/")
      }

      await expect(
        DemoToolPage({ params: Promise.resolve({ toolId: "02A-P9" }) })
      ).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/)
    })
  })
})
