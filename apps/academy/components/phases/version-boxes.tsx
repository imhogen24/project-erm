import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { ScreenRowName } from "@/components/phases/phase-boxes"
import { StateRing } from "@/components/look/state"
import { THESIS_ONLY } from "@/lib/phase-results"
import { dayOf } from "@/lib/project-calendar"
import { keptToolPath, versionPath } from "@/lib/project-paths"
import { wordOf } from "@/lib/states"

const shown = (time: Date) => shownDay(dayOf(time))

// The kept versions of a phase, the newest first, each with the link to its page.
export function EarlierVersionsBox({
  projectId,
  workbook,
  versions,
}: {
  projectId: string
  workbook: Parameters<typeof versionPath>[1]
  versions: {
    number: number
    approvedAt: Date
    approvedBy: string
    isThesisOnly: boolean
    replacedAt?: Date
  }[]
}) {
  return (
    <LookBlock title="Earlier versions" count={versions.length}>
      <LookList
        label="Earlier versions"
        columns={{
          name: "Version",
          facts: ["Approved", "Replaced"],
          action: "Open",
        }}
        template="8rem minmax(0, 1fr) minmax(0, 1fr) max-content"
      >
        {versions.map(({ number, approvedAt, approvedBy, ...version }) => (
          <LookListRow
            key={number}
            opens
            name={
              <LookListName label="Version">
                <span className="look-list-title tabular-nums">
                  Version <span>{number}</span>
                </span>
              </LookListName>
            }
            facts={
              <>
                <LookListFact label="Approved" says>
                  <span>
                    {shown(approvedAt)}, by {approvedBy}
                  </span>
                  {version.isThesisOnly && <span>{THESIS_ONLY}</span>}
                </LookListFact>
                <LookListFact label="Replaced" says>
                  {version.replacedAt && (
                    <span>{shown(version.replacedAt)}</span>
                  )}
                </LookListFact>
              </>
            }
            action={
              <LookListAction label="Open">
                <Link
                  href={versionPath(projectId, workbook, number)}
                  className="stretched-link look-ink-full"
                >
                  Open version {number}
                </Link>
              </LookListAction>
            }
          />
        ))}
      </LookList>
    </LookBlock>
  )
}

// The screens of an approved phase or earlier version. With `hrefOf`, links go
// to that address instead of the team's earlier-version screen; with `isApproved`, rows
// show the screen alone, as every one of them is approved (for the client's phase page).
export function KeptScreensBox({
  projectId,
  version,
  screens,
  hrefOf,
  isApproved = false,
}: {
  projectId?: string
  version?: number
  screens: { toolId: string; name: string }[]
  hrefOf?: (toolId: string) => string
  isApproved?: boolean
}) {
  const addressOf = (toolId: string) =>
    hrefOf ? hrefOf(toolId) : keptToolPath(projectId!, toolId, version!)

  return (
    <LookBlock title="Screens" count={screens.length}>
      <LookList
        label="Screens"
        columns={{ name: "Screen", state: isApproved ? undefined : "State" }}
        template={`minmax(0, 1fr)${isApproved ? "" : " max-content"}`}
        className="look-list-signs"
      >
        {screens.map((screen) => (
          <LookListRow
            key={screen.toolId}
            opens
            name={
              <LookListName
                label="Screen"
                lead={
                  <StateRing
                    kind="screen"
                    is={isApproved ? "approved" : "locked"}
                  />
                }
              >
                <ScreenRowName
                  screen={screen}
                  href={addressOf(screen.toolId)}
                />
              </LookListName>
            }
            state={
              !isApproved && (
                <LookListState label="State">
                  {wordOf("screen", "locked")}
                </LookListState>
              )
            }
          />
        ))}
      </LookList>
    </LookBlock>
  )
}
