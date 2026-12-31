"use client"

import { usePathname, useSearchParams } from "next/navigation"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"

import { MinutesPanel } from "@/components/minutes/minutes-panel"

type Minutes = {
  open: () => void
  openOne: (minutesId: string) => void
  // The minutes somebody is looking at now.
  shown?: string
  // The project whose page is open. A page nobody may see names none.
  setHere: (projectId: string | undefined) => void
}

const MinutesContext = createContext<Minutes>({
  open: () => undefined,
  openOne: () => undefined,
  setHere: () => undefined,
})

// Opens the panel Meeting minutes, from any component of a project's page.
export const useOpenMinutes = () => useContext(MinutesContext).open

// Opens the panel on one set of minutes, by its ID. The way back leads to the list.
export const useOpenOneMinutes = () => useContext(MinutesContext).openOne

// The ID of the minutes the panel shows now, none while it is closed or shows a list.
export const useShownMinutes = () => useContext(MinutesContext).shown

const PARAM = "minutes"

// Puts the minutes that are open in the address, or takes them out. The page behind the
// panel is not loaded again.
function writeAddress(minutesId: string | undefined) {
  const url = new URL(window.location.href)

  if (minutesId) {
    url.searchParams.set(PARAM, minutesId)
  } else {
    url.searchParams.delete(PARAM)
  }

  if (url.href !== window.location.href) {
    window.history.replaceState(null, "", url)
  }
}

// The page that is open, without what its panel shows and what a list on it is searched
// by.
function addressOf(path: string, search: { toString: () => string }) {
  const others = new URLSearchParams(search.toString())

  others.delete("q")
  others.delete(PARAM)

  return `${path}?${others}`
}

// The page behind the panel: a phase, a screen, or another page of the project.
function pageOf(path: string) {
  const [, projects, projectId, kind, of] = path.split("/")

  return {
    projectId: projects === "projects" ? projectId : undefined,
    behind: {
      workbook: kind === "phases" ? of : undefined,
      toolId: kind === "tools" && of ? decodeURIComponent(of) : undefined,
      page: kind,
    },
  }
}

// Holds the one panel, over whichever page of a project is open. The layout stays while
// people move between pages, so it opens again on the minutes it was closed on.
export function MinutesProvider({ children }: { children: ReactNode }) {
  const path = usePathname()
  const search = useSearchParams()
  const linked = search.get(PARAM) ?? undefined
  const address = addressOf(path, search)
  const { projectId, behind } = pageOf(path)

  const [here, setHere] = useState<string>()
  const [isOpen, setIsOpen] = useState(linked !== undefined)

  const [last, setLast] = useState<{ projectId?: string; id?: string }>({
    projectId,
    id: linked,
  })

  const [seen, setSeen] = useState({ address, linked })
  const openId = last.projectId === projectId ? last.id : undefined

  if (seen.address !== address || seen.linked !== linked) {
    setSeen({ address, linked })

    if (linked !== undefined) {
      setLast({ projectId, id: linked })
      setIsOpen(true)
    } else if (seen.address !== address || openId !== undefined) {
      // Another page closes it, and so does a link to the page behind it.
      setIsOpen(false)
    }
  }

  const show = useCallback(
    (id: string | undefined) => {
      setLast({ projectId, id })
      writeAddress(id)
    },
    [projectId]
  )

  const minutes = useMemo(
    () => ({
      open: () => {
        setIsOpen(true)
        writeAddress(openId)
      },
      openOne: (id: string) => {
        setIsOpen(true)
        show(id)
      },
      shown: isOpen ? openId : undefined,
      setHere,
    }),
    [isOpen, openId, show]
  )

  return (
    <MinutesContext.Provider value={minutes}>
      {children}
      {projectId !== undefined && here === projectId && (
        <MinutesPanel
          key={projectId}
          projectId={projectId}
          behind={behind}
          address={address}
          isOpen={isOpen}
          openId={openId}
          onShow={show}
          onClose={() => {
            setIsOpen(false)
            writeAddress(undefined)
          }}
        />
      )}
    </MinutesContext.Provider>
  )
}

// Says which project's page is open. Only a page that let the person in draws it, so
// the panel never opens over "Page not found".
export function MinutesHere({ projectId }: { projectId: string }) {
  const { setHere } = useContext(MinutesContext)

  useEffect(() => {
    setHere(projectId)

    return () => setHere(undefined)
  }, [projectId, setHere])

  return null
}
