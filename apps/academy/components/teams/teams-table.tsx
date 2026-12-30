import { shownDay } from "@imhogen/engine/fields/shown-day"

import Link from "next/link"

import { wordOf } from "@/lib/states"
import { LookState } from "@/components/look/state"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListPair,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { projectPath } from "@/lib/project-paths"
import type { TeamOverviewRow } from "@/lib/team-overview"

// Read-only list of a workspace's teams. A project title is a link only when
// the owner holds a role on that project.
export function TeamsTable({ rows }: { rows: readonly TeamOverviewRow[] }) {
  return (
    <LookList
      label="Teams"
      columns={{
        name: "Project",
        state: "Phase",
        facts: ["Leader", "Supervisor", "Next date", "Waiting for approval"],
      }}
      template="minmax(0, 1.4fr) minmax(0, 1fr) max-content minmax(0, 1.2fr) max-content"
    >
      {rows.map((row) => (
        <LookListRow
          key={row.id}
          opens={row.canOpen}
          name={
            <LookListName label="Project">
              {row.canOpen ? (
                <Link
                  href={projectPath(row.id)}
                  className="look-list-title stretched-link"
                >
                  {row.title}
                </Link>
              ) : (
                <span className="look-list-title">{row.title}</span>
              )}
              <span>
                {row.code}, {row.route}
              </span>
            </LookListName>
          }
          state={
            <LookListState label="Phase">
              {row.state === "ready" && row.phase ? (
                <LookState kind="phase" is={row.phase.state}>
                  P{row.phase.number} {wordOf("phase", row.phase.state)}
                </LookState>
              ) : (
                <LookState kind="project" is={row.state} />
              )}
            </LookListState>
          }
          facts={
            <>
              <LookListPair>
                <LookListFact label="Leader" says>
                  {row.leader}
                </LookListFact>
                <LookListFact label="Supervisor" says>
                  {row.supervisor ?? "-"}
                </LookListFact>
              </LookListPair>
              <LookListFact label="Next date" says>
                {row.nextDate && (
                  <>
                    <span
                      className={
                        row.nextDate.isLate
                          ? "look-ink-wrong whitespace-nowrap"
                          : "whitespace-nowrap"
                      }
                    >
                      {shownDay(row.nextDate.date)}
                      {row.nextDate.isLate && (
                        <span className="sr-only"> (late)</span>
                      )}
                    </span>
                    <span className="look-ink-quiet whitespace-nowrap">
                      {row.nextDate.lateCount > 1
                        ? `P${row.nextDate.phase}, ${row.nextDate.lateCount} phases late`
                        : `P${row.nextDate.phase}`}
                    </span>
                  </>
                )}
              </LookListFact>
              <LookListFact label="Waiting for approval">
                {row.waiting.length > 0 && (
                  <ul className="flex flex-col gap-1">
                    {row.waiting.map((item) => (
                      <li key={item.key} className="flex flex-col">
                        <span className="text-(--text-body)">{item.what}</span>
                        <span>
                          {item.waited}, {item.forWhom}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </LookListFact>
            </>
          }
        />
      ))}
    </LookList>
  )
}
