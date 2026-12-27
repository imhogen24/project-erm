"use client"

import { FileTextIcon, SealCheckIcon } from "@phosphor-icons/react"
import Link from "next/link"
import { Fragment } from "react"
import { usePathname } from "next/navigation"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { stateLabel } from "@imhogen/ui/components/state-badge"
import { ToolLock, ToolMark } from "@imhogen/ui/components/tool-mark"
import { Folder, Tree } from "@imhogen/ui/components/ui/file-tree"
import type { ProjectNav } from "@imhogen/ui/lib/project-nav"

// A folder inside a workbook, such as "wb05/P3a", told apart from the
// workbooks' own folders.
function folderValue(workbook: string, folder: string) {
  return `${workbook}/${folder}`
}

// The words the app uses in the tree.
export type TreeWords = {
  // What the tree is called to a screen reader, such as "Project tools".
  tree: string
  // A folder with nothing built yet, such as "No tools yet".
  empty: string
  // Said to a screen reader before a tool that cannot open yet, such as "Not
  // open yet".
  shut: string
}

// The project's workbooks as folders and their tools as links, so a tool opens
// from anywhere in the project. The workbook of the open tool, or of the open
// page of its own (`page`), starts open, and
// otherwise the one the app names (`startsOpen`), or the first.
export function ProjectTree({
  project,
  words,
  startsOpen,
  baseHref = `/projects/${project.id}`,
}: {
  project: Pick<ProjectNav, "id" | "workbooks">
  words: TreeWords
  startsOpen?: string
  // Base address for tool links, such as "/demo". Defaults to "/projects/<id>".
  baseHref?: string
}) {
  const pathname = usePathname()
  const current = pathname.split("/tools/")[1]

  const open =
    project.workbooks.find(
      (workbook) =>
        workbook.page?.href === pathname ||
        // A page under it, such as an earlier version of the phase.
        (workbook.page && pathname.startsWith(`${workbook.page.href}/`)) ||
        workbook.morePages?.some(({ href }) => href === pathname) ||
        workbook.tools.some((tool) => tool.toolId === current)
    ) ??
    project.workbooks.find((workbook) => workbook.id === startsOpen) ??
    project.workbooks[0]

  // The folder holding the open tool starts open too.
  const openFolder = open?.tools.find((tool) => tool.toolId === current)?.folder

  return (
    <Tree
      key={`${open?.id}:${openFolder}`}
      indicator
      initialExpandedItems={
        open
          ? [open.id, ...(openFolder ? [folderValue(open.id, openFolder)] : [])]
          : []
      }
      aria-label={words.tree}
      className="min-h-0 flex-1 pb-2"
    >
      {project.workbooks.map((workbook) => (
        <Folder
          key={workbook.id}
          value={workbook.id}
          element={workbook.label}
          className="nav-folder"
        >
          {workbook.page && (
            <Link
              href={workbook.page.href}
              aria-current={
                workbook.page.href === pathname ? "page" : undefined
              }
              className="nav-tool"
            >
              <SealCheckIcon aria-hidden className="size-3 shrink-0" />
              <span className="min-w-0 flex-1 truncate">
                {workbook.page.label}
              </span>
            </Link>
          )}
          {workbook.morePages?.map((page) => (
            <PageRow
              key={page.href}
              page={page}
              shut={workbook.shut ?? words.shut}
              isCurrent={page.href === pathname}
            />
          ))}
          {workbook.tools.length === 0 && (
            <EmptyState
              size="inline"
              className="px-2 py-1.5"
              title={words.empty}
            />
          )}
          {workbook.tools.map((tool) => {
            if (!tool.folder) {
              return (
                <ToolRow
                  key={tool.toolId}
                  baseHref={baseHref}
                  tool={tool}
                  shut={workbook.shut ?? words.shut}
                  current={current}
                />
              )
            }

            // A folder of tools, such as WB05's P3a, shown where its first
            // tool would be.
            const folder = workbook.folders?.find(
              (each) => each.id === tool.folder
            )

            const first = workbook.tools.find(
              (each) => each.folder === tool.folder
            )

            if (!folder || first !== tool) {
              return null
            }

            return (
              <Folder
                key={folder.id}
                value={folderValue(workbook.id, folder.id)}
                element={folder.label}
                className="nav-folder"
              >
                {workbook.tools
                  .filter((each) => each.folder === folder.id)
                  .map((each) => (
                    <ToolRow
                      key={each.toolId}
                      baseHref={baseHref}
                      tool={each}
                      shut={workbook.shut ?? words.shut}
                      current={current}
                    />
                  ))}
              </Folder>
            )
          })}
        </Folder>
      ))}
    </Tree>
  )
}

// A page of the workbook under its first one, or a greyed row until it opens.
function PageRow({
  page: { href, label, open },
  shut,
  isCurrent,
}: {
  page: { href: string; label: string; open: boolean }
  shut: string
  isCurrent: boolean
}) {
  const icon = <FileTextIcon aria-hidden className="size-3 shrink-0" />
  const name = <span className="min-w-0 flex-1 truncate">{label}</span>

  return open ? (
    <Link
      href={href}
      aria-current={isCurrent ? "page" : undefined}
      className="nav-tool"
    >
      {icon}
      {name}
    </Link>
  ) : (
    <span aria-disabled="true" data-shut="true" className="nav-tool">
      {icon}
      <span className="sr-only">{shut}: </span>
      {name}
    </span>
  )
}

type NavTool = ProjectNav["workbooks"][number]["tools"][number]

// A tool as a link, or as a shut row until the tool before it is locked.
function ToolRow({
  baseHref,
  tool,
  shut,
  current,
}: {
  baseHref: string
  tool: NavTool
  shut: string
  current: string | undefined
}) {
  if (!tool.access) {
    // The person's roles may not open it: listed so the whole route shows,
    // greyed out, never a link, and with no state.
    return (
      <span
        aria-disabled="true"
        data-no-access="true"
        title="You don't have access to this tool"
        className="nav-tool"
      >
        <span aria-hidden className="size-3 shrink-0" />
        <span className="sr-only">No access: </span>
        <span className="min-w-0 flex-1 truncate">{tool.name}</span>
      </span>
    )
  }

  return tool.open ? (
    <Fragment>
      <Link
        href={`${baseHref}/tools/${tool.toolId}`}
        aria-current={tool.toolId === current ? "page" : undefined}
        className="nav-tool"
      >
        <ToolMark state={tool.state} />
        <span className="sr-only">{stateLabel(tool.state)}: </span>
        <span className="min-w-0 flex-1 truncate" title={tool.name}>
          {tool.name}
        </span>
        <ToolLock state={tool.state} />
      </Link>
      {tool.cycles?.map((entry) => (
        // Each payment milestone's record of the tool, such as
        // "D3.3 · 2.2 Fabrication Milestone".
        <Link
          key={entry.cycle}
          href={`${baseHref}/tools/${tool.toolId}?cycle=${entry.cycle}`}
          className="nav-tool ps-6"
        >
          <ToolMark state={entry.state} />
          <span className="sr-only">{stateLabel(entry.state)}: </span>
          <span
            className="min-w-0 flex-1 truncate"
            title={`${tool.toolId} · ${entry.label}`}
          >
            {tool.toolId} · {entry.label}
          </span>
          <ToolLock state={entry.state} />
        </Link>
      ))}
    </Fragment>
  ) : (
    // Not open until the tool before it is locked, so not a link.
    <span aria-disabled="true" data-shut="true" className="nav-tool">
      <ToolMark state={tool.state} />
      <span className="sr-only">{shut}: </span>
      <span className="min-w-0 flex-1 truncate" title={tool.name}>
        {tool.name}
      </span>
      <ToolLock state={tool.state} />
    </span>
  )
}
