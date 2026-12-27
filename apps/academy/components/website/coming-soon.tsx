import { Badge } from "@imhogen/ui/components/ui/badge"
import { COMING_SOON } from "@/lib/comparison"

// The mark of what the app cannot do yet (`comingSoon` in lib/website.ts).
export function ComingSoon() {
  return <Badge variant="secondary">{COMING_SOON}</Badge>
}
