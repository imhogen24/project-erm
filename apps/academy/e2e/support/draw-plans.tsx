import { renderToStaticMarkup } from "react-dom/server"

import { PlansPage } from "@/components/website/plans-page"
import { PlansSection } from "@/components/website/plans-section"
import type { PlansOnSale } from "@/lib/plan-prices"

// Prints the page /plans and the landing page's part about plans as they are drawn with one
// and with both paid plans on sale. drawnPlans in ./plans.ts runs it, because a browser
// test cannot draw a component itself.
const onSale = {
  one: { capstone_pro: true, studio_ai: false },
  both: { capstone_pro: true, studio_ai: true },
} satisfies Record<string, PlansOnSale>

process.stdout.write(
  JSON.stringify(
    Object.fromEntries(
      Object.entries(onSale).map(([name, sold]) => [
        name,
        {
          page: renderToStaticMarkup(<PlansPage onSale={sold} />),
          section: renderToStaticMarkup(<PlansSection onSale={sold} />),
        },
      ])
    )
  )
)
