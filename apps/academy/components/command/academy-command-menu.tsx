"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useState, type ReactNode } from "react"

import { CommandMenu } from "@imhogen/ui/components/command-menu"
import { LeaveQuestion, saveAll } from "@imhogen/ui/components/leave-guard"
import { RingSign } from "@/components/look/state"
import { useCommandExtras } from "@/components/command/use-command-extras"
import {
  useOpenMinutes,
  useOpenOneMinutes,
} from "@/components/minutes/minutes-provider"
import {
  useOpenStandard,
  useOpenStandards,
  useOwnEntries,
} from "@/components/standards/standards-provider"
import { ownStandardMessages } from "@/lib/own-standards"
import {
  commandGroupsOf,
  type AcademyRow,
  type CommandSource,
  type ScreenHere,
} from "@/lib/command-rows"

// The screen whose page is open, from its address.
function screenAt(
  path: string,
  version: string | null
): ScreenHere | undefined {
  const [, projects, , kind, toolId] = path.split("/")

  return projects === "projects" && kind === "tools" && toolId
    ? {
        toolId: decodeURIComponent(toolId),
        version: version === null ? undefined : Number(version),
      }
    : undefined
}

// Downloads as the link Export PDF does, without leaving the page.
function download(href: string) {
  const link = document.createElement("a")

  link.href = href
  link.download = ""
  link.click()
}

// Academy's command menu, around every signed-in page: its rows, and what picking one
// does. It is only a shortcut: each page, panel and download checks the person itself.
export function AcademyCommandMenu({
  source,
  children,
}: {
  source: CommandSource
  children: ReactNode
}) {
  const router = useRouter()
  const path = usePathname()
  const version = useSearchParams().get("version")
  const openStandards = useOpenStandards()
  const openStandard = useOpenStandard()
  const openMinutes = useOpenMinutes()
  const openOneMinutes = useOpenOneMinutes()
  const { extras, notice, read } = useCommandExtras(source.project?.id)
  const { own, read: readOwn } = useOwnEntries()

  // What is still being read, or could not be, of either.
  const notices = [
    notice,
    own?.state === "failed" && ownStandardMessages.notSearched,
    own?.state === "reading" &&
      own.entries.length === 0 &&
      ownStandardMessages.searching,
  ].filter(Boolean)

  // What waits for Leave, once saving failed.
  const [asking, setAsking] = useState<{ go: () => void }>()
  const here = screenAt(path, version)

  // A jump made by code does not wait for a sheet to save, as a link does.
  async function leave(go: () => void) {
    if (await saveAll()) {
      go()
    } else {
      setAsking({ go })
    }
  }

  async function pick({ action }: AcademyRow) {
    switch (action.kind) {
      case "page": {
        const { href } = action

        // An earlier version of a screen is another page than the screen.
        if (href !== path || version !== null) {
          await leave(() => router.push(href))
        }

        break
      }

      case "minutes": {
        const { id } = action

        await leave(() =>
          id === undefined ? openMinutes() : openOneMinutes(id)
        )

        break
      }

      case "standards":
        if (action.key === undefined) {
          openStandards()
        } else {
          openStandard(action.key)
        }

        break
      case "download":
        // So the file has what was just typed. When that fails it has what is saved,
        // and the page says so.
        await saveAll()
        download(action.href)
    }
  }

  return (
    <>
      <CommandMenu
        title="Search"
        placeholder="Search screens, standards, minutes and downloads"
        groupsOf={(search) =>
          commandGroupsOf(source, extras, search, here, own?.entries).map(
            (group) => ({
              ...group,
              rows: group.rows.map((row) => ({
                ...row,
                sign: row.ring && <RingSign ring={row.ring} />,
              })),
            })
          )
        }
        notice={notices.length > 0 ? notices.join(" ") : undefined}
        onOpen={() => {
          read()
          readOwn()
        }}
        onPick={(row) => void pick(row)}
      >
        {children}
      </CommandMenu>
      <LeaveQuestion
        open={asking !== undefined}
        onStay={() => setAsking(undefined)}
        onLeave={() => {
          setAsking(undefined)
          asking?.go()
        }}
      />
    </>
  )
}
