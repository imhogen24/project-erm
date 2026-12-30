import Link from "next/link"

import { LookMessage } from "@/components/look/message"
import type { PaidDesignShown } from "@/lib/linked-rows"
import { projectPath } from "@/lib/project-paths"

// That a research project has paid for one linked design, and which project uses it.
export function PaidDesignLine({ usedBy }: PaidDesignShown) {
  return (
    <LookMessage role="note">
      One linked design is paid for
      {usedBy && (
        <>
          , used by{" "}
          {usedBy.projectId ? (
            <Link
              href={projectPath(usedBy.projectId)}
              className="look-text-link whitespace-nowrap"
            >
              {usedBy.code}
            </Link>
          ) : (
            <span className="whitespace-nowrap">{usedBy.code}</span>
          )}
        </>
      )}
      .
    </LookMessage>
  )
}
