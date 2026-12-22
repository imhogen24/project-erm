import Link from "next/link"

import { EmptyState } from "@/components/empty-state"
import { PageSheet } from "@/components/page-sheet"
import { Button } from "@/components/ui/button"

// Every address that leads nowhere: a page that does not exist, and a project
// or tool the person is not on, so nobody can tell whether a project exists.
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
                <Link href="/">Your projects</Link>
              </Button>
            }
          />
        </PageSheet>
      </main>
    </div>
  )
}
