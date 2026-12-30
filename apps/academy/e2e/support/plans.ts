import { execFileSync } from "node:child_process"

import type { Page } from "./test"

type Drawn = Record<"one" | "both", { page: string; section: string }>

let drawn: Drawn | undefined

// The public pages as they are drawn with one paid plan on sale, and with both. A component
// cannot be drawn in a browser test itself, so Bun does it (draw-plans.tsx).
function drawnPlans(): Drawn {
  // SAFETY: draw-plans.tsx prints exactly this.
  drawn ??= JSON.parse(
    execFileSync("bun", ["e2e/support/draw-plans.tsx"], { encoding: "utf8" })
  ) as Drawn

  return drawn
}

// Puts another day into the open page /plans, which has the styles of both pages: the whole
// page, or the landing page's part about plans alone. The live app has no address for it.
export async function showDay(
  page: Page,
  day: keyof Drawn,
  part: keyof Drawn["one"] = "page"
) {
  await page.evaluate(
    ({ html, isPage }) => {
      const look = document.querySelector(".look")!

      if (isPage) {
        look.outerHTML = html
      } else {
        look.querySelector("main")!.innerHTML = html
      }
    },
    { html: drawnPlans()[day][part], isPage: part === "page" }
  )
}
