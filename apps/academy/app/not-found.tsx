import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Button } from "@imhogen/ui/components/ui/button"

// Every address that leads nowhere.
export default function NotFound() {
  return (
    <div className="drafting-grid min-h-svh py-[var(--inset)]">
      <main className="table-home">
        <PageSheet title="Page not found">
          <EmptyState
            drawing="bracket"
            title="There is nothing at this address"
            action={
              <Button asChild size="lg">
                <Link href="/">Go to the start page</Link>
              </Button>
            }
          />
        </PageSheet>
      </main>
    </div>
  )
}
