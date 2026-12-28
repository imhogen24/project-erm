"use client"

import { usePathname, useRouter } from "next/navigation"

import { Button } from "@imhogen/ui/components/ui/button"

// Shows the whole list again when a search finds nothing. The button goes with its
// empty state, so the keyboard goes back to the search box.
export function ClearSearch() {
  const router = useRouter()
  const pathname = usePathname()

  return (
    <Button
      variant="outline"
      onClick={() => {
        document
          .querySelector<HTMLInputElement>('[role="search"] input')
          ?.focus()
        router.replace(pathname, { scroll: false })
      }}
    >
      Clear search
    </Button>
  )
}
