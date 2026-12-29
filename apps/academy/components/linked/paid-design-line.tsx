import Link from "next/link"

import type { PaidDesignShown } from "@/lib/linked-rows"
import { projectPath } from "@/lib/project-paths"

// That a research project has paid for one linked design, and which project uses it.
export function PaidDesignLine({ usedBy }: PaidDesignShown) {
  return (
    <p className="note-panel text-sm">
      One linked design is paid for
      {usedBy && (
        <>
          , used by{" "}
          {usedBy.projectId ? (
            <Link
              href={projectPath(usedBy.projectId)}
              className="whitespace-nowrap underline underline-offset-4"
            >
              {usedBy.code}
            </Link>
          ) : (
            <span className="whitespace-nowrap">{usedBy.code}</span>
          )}
        </>
      )}
      .
    </p>
  )
}
