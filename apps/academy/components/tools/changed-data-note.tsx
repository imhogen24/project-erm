import { LookMessage } from "@/components/look/message"
import { ChangedValues } from "@/components/phases/changed-values"
import { LineLink } from "@/components/table-line"
import { phaseCode } from "@/lib/phase-changes"
import { keptToolPath } from "@/lib/project-paths"
import type { Phase } from "@/lib/project-routes"

// Says above a sheet what changed in an earlier phase since this screen used it, until
// the supervisor agrees that it still holds, or approves the phase again.
export function ChangedDataNote({
  projectId,
  mark: { changedIn, before, changes },
}: {
  projectId: string
  mark: {
    changedIn: Phase
    // The version from before the change.
    before: number
    changes: {
      screen: { toolId: string }
      field: string
      label: string
      values?: { was: string; now: string }
    }[]
  }
}) {
  return (
    <LookMessage>
      <div className="flex flex-col gap-3">
        {changes.map(({ screen, field, label, values }) => (
          <div
            key={`${screen.toolId} ${field}`}
            className="flex flex-col gap-1"
          >
            <p className="font-medium">
              {label} changed in {phaseCode(changedIn)}
            </p>
            {values ? (
              <ChangedValues values={values} />
            ) : (
              <LineLink href={keptToolPath(projectId, screen.toolId, before)}>
                Open version {before}
              </LineLink>
            )}
          </div>
        ))}
      </div>
    </LookMessage>
  )
}
