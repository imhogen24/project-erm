import { LockSimpleIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"
import { Fragment } from "react"
import { notFound } from "next/navigation"
import { z } from "zod"

import { AppSidebar } from "@/components/app-sidebar"
import { BackLink } from "@imhogen/ui/components/back-link"
import { ClientRequestPanel } from "@/components/client-request-panel"
import { DecideChange } from "@imhogen/ui/components/decide-change"
import { DeliveryChip } from "@/components/delivery-chip"
import { Grain } from "@imhogen/ui/components/grain"
import { MobileBar } from "@/components/mobile-bar"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { RequestChange } from "@imhogen/ui/components/request-change"
import { TableBox } from "@imhogen/ui/components/sheet-table"
import { StateBadge } from "@imhogen/ui/components/state-badge"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { isItAdmin } from "@/lib/roles"
import { requireSession } from "@/lib/session"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { registeredTools } from "@/lib/tools"
import { ACKNOWLEDGEMENT } from "@/server/acknowledgement/acknowledgement"
import { projectDelivery } from "@/server/acknowledgement/delivery"
import { changeControlsFor } from "@imhogen/engine/change-requests/controls"
import { getDatabase } from "@/server/database"
import { getClientRequestPreview } from "@/server/intake/preview"
import { PermissionDeniedError } from "@imhogen/engine/permissions"
import { isWorkHalted } from "@/server/permissions/work-halted"
import { getProjectOverview } from "@imhogen/engine/projects/projects"

import { decideChangeAction, requestChangeAction } from "./actions"
import { projectNav, workbookNumber, workbookTitle } from "./sidebar"

// Every box is a whole number of grid squares and shares its lines.
const square = "grid-square relative isolate bg-background"

// The most tile columns the overview can have: one per 384px of width.
const MOST_COLUMNS = 10

// The empty squares that fill a workbook's last row, so the next workbook
// starts on a fresh row with no gap. How many are needed depends on how many
// columns fit, which only the browser knows, so each filler lists the column
// counts it shows at (see .filler-square in app/globals.css).
function fillers(tiles: number) {
  const shown: number[][] = []

  for (let columns = 2; columns <= MOST_COLUMNS; columns++) {
    const empty = (columns - (tiles % columns)) % columns

    for (let index = 0; index < empty; index++) {
      shown[index] = [...(shown[index] ?? []), columns]
    }
  }

  return shown
}

export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const session = await requireSession()

  // An id that cannot be a project looks the same as one that is not found.
  if (!z.uuid().safeParse(projectId).success) {
    notFound()
  }

  let overview

  try {
    overview = await getProjectOverview(
      getDatabase(),
      session.user.id,
      projectId,
      registeredTools
    )
  } catch (error) {
    if (error instanceof PermissionDeniedError) {
      notFound()
    }

    throw error
  }

  // A D3.11 locked with the halt answered Yes, until its D3.8 is approved.
  const halted = await isWorkHalted(getDatabase(), projectId)

  // Only to decide whether the top bar offers the invite page.
  const canInvite = await isItAdmin(session.user.id)

  const clientRequest = await getClientRequestPreview(
    getDatabase(),
    session.user.id,
    projectId
  )

  const controls = await changeControlsFor({
    ctx: { database: getDatabase(), actor: session.user.id },
    input: { projectId },
  })

  // D1.4's tile says whether the client got the email. Only read when the
  // person sees that tile.
  const delivery = overview.tools.some(
    (tool) => tool.toolId === ACKNOWLEDGEMENT && tool.state === "locked"
  )
    ? await projectDelivery(getDatabase(), projectId)
    : null

  const controlOf = new Map(
    controls.records.map((control) => [control.toolId, control])
  )

  const workbooks = new Map<string, typeof overview.tools>()

  for (const tool of overview.tools) {
    workbooks.set(tool.workbook, [
      ...(workbooks.get(tool.workbook) ?? []),
      tool,
    ])
  }

  // The day the machine was handed over and its warranty starts, once
  // D11.4 locks: under the title on a narrow screen, under the project's
  // card in the sidebar on a wide one.
  const handedOver = (overview.handoverDate || overview.warrantyStartDate) && (
    <>
      {overview.handoverDate && (
        <span>Handed over {shownDay(overview.handoverDate)}</span>
      )}
      {overview.warrantyStartDate && (
        <span>Warranty from {shownDay(overview.warrantyStartDate)}</span>
      )}
    </>
  )

  return (
    <>
      <MobileBar className="xl:hidden" canInvite={canInvite} />
      <div className="drafting-grid min-h-svh py-[var(--inset)]">
        <AppSidebar
          name={session.user.name}
          project={projectNav(overview)}
          projectActions={
            <>
              {clientRequest && (
                <ClientRequestPanel request={clientRequest} inSidebar />
              )}
              {handedOver && (
                <div className="flex flex-col gap-1 px-2 pt-1 text-sm text-muted-foreground">
                  {handedOver}
                </div>
              )}
            </>
          }
        />
        <main className="table-wide table-home">
          <BackLink href="/" className="mb-3 border-y bg-background xl:hidden">
            Your projects
          </BackLink>
          <PageSheet
            title={overview.name}
            below={
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
                <Badge variant="secondary">
                  {overview.serviceTrack.replace("_", " ")}
                </Badge>
                <span className="tabular-nums">{overview.requestId}</span>
                {handedOver}
                {halted && (
                  <span
                    aria-label="Work halted"
                    className="flex flex-wrap items-center gap-2"
                  >
                    <Badge variant="destructive">Work halted</Badge>
                    <span>
                      A milestone payment is overdue: later workbooks are read
                      only until it is reconciled.
                    </span>
                  </span>
                )}
              </div>
            }
            actions={
              clientRequest && <ClientRequestPanel request={clientRequest} />
            }
            flush
            namedBySidebar
          >
            {controls.waiting.length > 0 && (
              <div className={`${square} mt-[var(--cell)] px-6 py-6`}>
                <Grain />
                <TableBox title="Change requests waiting" className="relative">
                  <ul className="flex flex-col">
                    {controls.waiting.map((request) => (
                      <li
                        key={request.id}
                        className="flex flex-col gap-3 p-4 not-last:border-b not-last:border-foreground/20 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 flex-col gap-1">
                          <span className="text-sm font-medium break-words">
                            {`${request.toolId} ${request.toolName}`}
                          </span>
                          <span className="text-sm break-words">
                            {request.reason}
                          </span>
                          <span className="text-sm text-muted-foreground">
                            Asked by {request.requestedBy}
                          </span>
                        </div>
                        <DecideChange
                          requestId={request.id}
                          decide={decideChangeAction}
                        />
                      </li>
                    ))}
                  </ul>
                </TableBox>
              </div>
            )}
            {[...workbooks].map(([workbook, tools], position) => (
              <Fragment key={workbook}>
                {position > 0 && (
                  // A hatched strip, half a square tall, sets one workbook
                  // apart from the next.
                  <div
                    aria-hidden
                    className={`${square} workbook-break h-[calc(var(--cell)/2)]`}
                  >
                    <Grain />
                  </div>
                )}
                <section
                  id={workbook}
                  className="workbook-grid scroll-mt-[var(--cell)]"
                >
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(var(--cell)*4),1fr))]">
                    <div
                      className={`${square} flex h-[calc(var(--cell)*2)] items-end justify-between px-6 py-6 md:flex-col md:items-start`}
                    >
                      <Grain />
                      <h2 className="text-lg font-medium">
                        {workbookTitle(workbook)}
                      </h2>
                      <span
                        aria-hidden
                        className="outline-numeral font-mono text-6xl leading-none font-bold md:text-8xl"
                      >
                        {workbookNumber(workbook)}
                      </span>
                    </div>
                    <ul className="contents">
                      {tools.map((tool) =>
                        tool.waitingOn !== null ? (
                          // Not open until the tool before it is locked: no
                          // link, and it says what it waits on.
                          <li
                            key={tool.toolId}
                            data-shut="true"
                            className="tool-square grid-square relative isolate flex h-[calc(var(--cell)*2)] min-w-0 flex-col justify-between gap-4 p-6"
                          >
                            <Grain />
                            <div className="flex min-w-0 flex-col gap-1 px-1">
                              <span className="text-sm font-semibold tabular-nums">
                                {tool.toolId}
                              </span>
                              <span className="text-sm leading-snug break-words">
                                {tool.name}
                              </span>
                            </div>
                            <p className="shut-note px-1">
                              <LockSimpleIcon
                                aria-hidden
                                className="size-3.5"
                              />
                              {tool.note ??
                                (tool.waitingOn.length > 0
                                  ? `Opens after ${tool.waitingOn.join(", ")}`
                                  : "Not open yet")}
                            </p>
                          </li>
                        ) : (
                          <li
                            key={tool.toolId}
                            data-state={tool.state}
                            className="tool-square link-tile grid-square relative isolate flex h-[calc(var(--cell)*2)] min-w-0 flex-col justify-between gap-4 p-6"
                          >
                            <Grain />
                            <Link
                              href={`/projects/${projectId}/tools/${tool.toolId}`}
                              className="stretched-link flex min-w-0 flex-col gap-1 px-1"
                            >
                              <span className="text-sm font-semibold tabular-nums">
                                {tool.toolId}
                              </span>
                              <span className="text-sm leading-snug break-words">
                                {tool.name}
                              </span>
                            </Link>
                            <div className="above-stretch-row flex flex-wrap items-center justify-between gap-2 px-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <StateBadge state={tool.state} />
                                {tool.toolId === ACKNOWLEDGEMENT &&
                                  delivery && (
                                    <DeliveryChip status={delivery} />
                                  )}
                              </div>
                              {controlOf.get(tool.toolId)?.request && (
                                <span data-open="true" className="status-chip">
                                  {controlOf.get(tool.toolId)?.request
                                    ?.status === "approved"
                                    ? "Change approved"
                                    : "Change requested"}
                                </span>
                              )}
                              {controlOf.get(tool.toolId)?.canRequest && (
                                <RequestChange
                                  recordId={
                                    controlOf.get(tool.toolId)!.recordId
                                  }
                                  request={requestChangeAction}
                                />
                              )}
                            </div>
                          </li>
                        )
                      )}
                      {fillers(tools.length + 1).map((columns, index) => (
                        <li
                          key={`filler-${index}`}
                          aria-hidden
                          data-cols={columns.join(" ")}
                          className={`${square} filler-square h-[calc(var(--cell)*2)]`}
                        >
                          <Grain />
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              </Fragment>
            ))}
          </PageSheet>
        </main>
      </div>
    </>
  )
}
