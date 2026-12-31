import { ArrowCircleUpIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"

import { Button } from "@imhogen/ui/components/ui/button"

// Upgrade, the one button among the links of the menu. It opens the page Plan, and is quiet,
// as the white button belongs to the page.
export const UpgradeLink = ({ href }: { href: string }) => (
  <Button asChild variant="secondary" className="mb-2 w-full">
    <Link href={href}>
      <ArrowCircleUpIcon aria-hidden />
      Upgrade
    </Link>
  </Button>
)
