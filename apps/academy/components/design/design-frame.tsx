"use client"

import { useTheme } from "next-themes"
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from "react"

import { CommandMenuButton } from "@imhogen/ui/components/command-menu"
import { designParts } from "@/components/design/parts"
import { LivePhaseProvider, useLivePhase } from "@/components/design/live-phase"
import { AllPlaces } from "@/components/look/menu-places"
import { LookShell } from "@/components/look/shell"
import { LookSwitch } from "@/components/look/switch"
import { LookTabs } from "@/components/look/tabs"
import { DESIGN_PATH } from "@/lib/design-path"
import type { PhaseTree } from "@/lib/phase-tree"
import { DEMO_PATH } from "@/lib/project-paths"

// The part of the page that is read now: the last one whose head has passed under the bars.
function openPartOf(page: Window) {
  const { document } = page

  const isAtEnd =
    page.innerHeight + page.scrollY >= document.documentElement.scrollHeight - 2

  const passed = designParts.filter(({ id }) => {
    const part = document.getElementById(id)

    return part && part.getBoundingClientRect().top < 160
  })

  return (isAtEnd ? designParts : passed).at(-1)?.id ?? designParts[0].id
}

// The page in the phone. A new one with every page it loads, as the window stays the same and
// forgets who listens to it.
type Phone = { page: Window }

// The same of the page here, or of the one in the phone once it is there.
function useOpenPart(phone: Phone | undefined) {
  const [open, setOpen] = useState<string>(designParts[0].id)

  useEffect(() => {
    const page = phone?.page ?? window
    const read = () => setOpen(openPartOf(page))

    read()
    page.addEventListener("scroll", read, { passive: true })

    return () => page.removeEventListener("scroll", read)
  }, [phone])

  return open
}

const noChange = () => () => {}

function LightSwitch() {
  const { resolvedTheme, setTheme } = useTheme()

  // The server does not know the look of whoever asks.
  const isReady = useSyncExternalStore(
    noChange,
    () => true,
    () => false
  )

  return (
    <LookSwitch
      label="Light"
      isOn={isReady && resolvedTheme === "light"}
      onChange={(isLight) => setTheme(isLight ? "light" : "dark")}
    />
  )
}

// The frame of the app with the sample project's phases in it, one of which moves on this
// page.
function LiveShell(props: Omit<ComponentProps<typeof LookShell>, "tree">) {
  const { tree } = useLivePhase()

  return (
    <LookShell
      {...props}
      tree={{
        phases: tree.workbooks,
        startsOpen: tree.newest,
        basePath: DEMO_PATH,
        empty: "Not open yet",
      }}
    />
  )
}

// What /design sits in: the frame of the app itself, with the sample project in it and
// the parts of the family as tabs. On a phone it is the page itself in a window as wide as
// one, so that every rule for a phone is really asked.
export function DesignFrame({
  phases,
  title,
  mark,
  tools,
  foot,
  children,
}: {
  phases: PhaseTree
  title: string
  mark: string
  // At the end of the bar, and at the foot of the phone's Menu.
  tools: ReactNode
  foot: ReactNode
  children: ReactNode
}) {
  const [isOnPhone, setIsOnPhone] = useState(false)
  // Once it has loaded.
  const [phone, setPhone] = useState<Phone>()
  const open = useOpenPart(phone)

  // The tabs lead to the parts of the page that is seen, also after a link in the phone led
  // away from it.
  function leadPhone(event: MouseEvent) {
    const tab =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>("a.look-tab")
        : null

    if (phone && tab) {
      event.preventDefault()
      phone.page.location.assign(
        new URL(`${DESIGN_PATH}${tab.hash}`, phone.page.location.origin)
      )
    }
  }

  return (
    <LivePhaseProvider phases={phases}>
      <div data-sidebar="open" className="contents">
        <LiveShell
          isSignedIn={false}
          holder={{ href: DEMO_PATH, title, mark }}
          place={{ page: { href: DESIGN_PATH, label: "The family" } }}
          tools={
            <>
              <div className="look-bar-search">
                <CommandMenuButton>Search</CommandMenuButton>
              </div>
              {tools}
            </>
          }
          menu={
            <>
              <AllPlaces
                places={{
                  shown: [
                    { icon: "overview", href: DEMO_PATH, label: "Overview" },
                  ],
                  more: [],
                }}
              />
              <div className="look-menu-group">
                <p className="nav-group-title">Parts of the family</p>
                {designParts.map(({ id, label }) => (
                  <a key={id} href={`#${id}`} className="nav-link">
                    {label}
                  </a>
                ))}
                <LightSwitch />
              </div>
            </>
          }
          menuFoot={foot}
          tabs={
            <div className="contents" onClickCapture={leadPhone}>
              <LookTabs
                label="Parts of the family"
                tabs={designParts.map(({ id, label }) => ({
                  href: `#${id}`,
                  label,
                }))}
                current={`#${open}`}
                end={
                  <>
                    <LightSwitch />
                    <span className="look-design-phone-switch">
                      <LookSwitch
                        label="On a phone"
                        isOn={isOnPhone}
                        onChange={(is) => {
                          setIsOnPhone(is)
                          setPhone(undefined)
                        }}
                      />
                    </span>
                  </>
                }
              />
            </div>
          }
        >
          {isOnPhone && (
            <div className="look-design-phone">
              <iframe
                src={DESIGN_PATH}
                onLoad={({ currentTarget: { contentWindow } }) =>
                  setPhone(contentWindow ? { page: contentWindow } : undefined)
                }
                title="The family on a phone"
                width={390}
                height={844}
              />
            </div>
          )}
          <div hidden={isOnPhone}>{children}</div>
        </LiveShell>
      </div>
    </LivePhaseProvider>
  )
}
