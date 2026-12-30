import Link from "next/link"

import { Button } from "@imhogen/ui/components/ui/button"
import { LookEntrance } from "@/components/look/entrance"

// Every address that leads nowhere: a bench with nothing on it.
export default function NotFound() {
  return (
    <LookEntrance title="Page not found" stage="bench" isBare>
      <p>There is nothing at this address</p>
      <Button asChild size="lg" className="w-fit">
        <Link href="/">Go to the start page</Link>
      </Button>
    </LookEntrance>
  )
}
