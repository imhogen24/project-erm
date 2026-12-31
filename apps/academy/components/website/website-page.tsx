import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"
import { WebsiteBar } from "@/components/website/website-bar"
import { WebsiteFoot } from "@/components/website/website-foot"
import { websiteTheme } from "@/lib/website-theme"

// What the public pages share: the look, the top bar and the footer. The class of the look
// is here too, for a visitor without JavaScript: only a script can put it on <html>.
export function WebsitePage({
  current,
  hasQuotes,
  children,
}: {
  // The address of the page, for the link that leads to it.
  current?: string
  // Whether the footer links to the quotes (lib/public-quotes.ts).
  hasQuotes: boolean
  children: ReactNode
}) {
  return (
    <div className={cn("look", websiteTheme)}>
      <WebsiteBar current={current} />
      <main>{children}</main>
      <WebsiteFoot hasQuotes={hasQuotes} />
    </div>
  )
}
