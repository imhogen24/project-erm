import { RECEIVED_FEEDBACK_PATH } from "@/lib/app-feedback"
import type { ImhogenLink } from "@/lib/menu-links"

// The pages of IMHOGEN's staff. `newFeedback` is how many pieces wait to be read.
export const imhogenLinksOf = (newFeedback: number): ImhogenLink[] => [
  {
    href: RECEIVED_FEEDBACK_PATH,
    label: "Received feedback",
    count: newFeedback,
  },
]
