import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import {
  LookCell,
  LookEntry,
  LookGroup,
  LookLine,
  LookRows,
} from "@/components/look/rows"
import { ScreenRowName } from "@/components/phases/phase-boxes"
import { stateLabel } from "@imhogen/ui/components/state-badge"
import { LookMark } from "@/components/look/mark"
import { THESIS_ONLY } from "@/lib/phase-results"
import { dayOf } from "@/lib/project-calendar"
import { keptToolPath, versionPath } from "@/lib/project-paths"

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
    <LookGroup title="Earlier versions" count={versions.length}>
      <LookRows
        label="Earlier versions"
        columns={["Version", "Approved", "Replaced", "Open"]}
      >
        {versions.map(({ number, approvedAt, approvedBy, ...version }) => (
          <LookEntry key={number} className="look-history">
            <LookCell part="name" label="Version" showsLabel>
              <span className="look-entry-name tabular-nums">{number}</span>
            </LookCell>
            <LookLine>
              <LookCell label="Approved" showsLabel>
                <span>
                  {shown(approvedAt)}, by {approvedBy}
                </span>
                {version.isThesisOnly && <span> {THESIS_ONLY}</span>}
              </LookCell>
              <LookCell
                label="Replaced"
                showsLabel
                className={version.replacedAt ? undefined : "look-said"}
              >
                <span>
                  {version.replacedAt ? shown(version.replacedAt) : "-"}
                </span>
              </LookCell>
            </LookLine>
            <LookCell part="state" label="Open">
              <Link
                href={versionPath(projectId, workbook, number)}
                className="stretched-link text-foreground"
              >
                Open version {number}
              </Link>
            </LookCell>
          </LookEntry>
        ))}
      </LookRows>
    </LookGroup>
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
    <LookGroup title="Screens" count={screens.length}>
      <LookRows
        label="Screens"
        columns={isApproved ? ["Screen"] : ["Screen", "State"]}
      >
        {screens.map((screen) => (
          <LookEntry
            key={screen.toolId}
            mark={<LookMark is="done" />}
            className="look-screen"
          >
            <LookCell part="name" label="Screen">
              <ScreenRowName screen={screen} href={addressOf(screen.toolId)} />
            </LookCell>
            {!isApproved && (
              <LookCell part="state" label="State">
                {stateLabel("locked")}
              </LookCell>
            )}
          </LookEntry>
        ))}
      </LookRows>
    </LookGroup>
  )
}
