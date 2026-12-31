import { RECEIVED_FEEDBACK_PATH } from "@/lib/app-feedback"
import { GROUPS_PATH, SUPERVISORS_PATH, TEAMS_PATH } from "@/lib/groups"
import type { KeptPage } from "@/lib/kept-pages"
import type { AppLinks, ProjectLink } from "@/lib/menu-links"
import type { PhaseTree } from "@/lib/phase-tree"
import { PAYMENTS_PATH } from "@/lib/finance-payments"
import { thesisPath, toolPath } from "@/lib/project-paths"
import { shownStateOf } from "@/lib/states"
import { toolTitle } from "@/lib/tool-id"

// Every page of the menus that can be pinned, each with a key that stays the same whatever
// its address is. The links and when each shows come from lib/menu-links.ts, so a page that
// is not in somebody's menu is not here either.

const page = (
  key: string,
  { href, label }: { href: string; label: string },
  of?: string
): KeptPage => ({ kind: "page", key, href, label, ...(of && { of }) })

const lastPart = (href: string) => href.slice(href.lastIndexOf("/") + 1)

const supervisorKeys = new Map([
  [SUPERVISORS_PATH, "supervisors"],
  [TEAMS_PATH, "supervisor-teams"],
  [GROUPS_PATH, "groups"],
])

const imhogenKeys = new Map([[RECEIVED_FEEDBACK_PATH, "received-feedback"]])

// The pages outside a project. `openWorkspace` is the one whose pages the links have.
export function pagesOfApp(
  links: AppLinks,
  openWorkspace?: { id: string; name: string }
): KeptPage[] {
  // Only someone in more than one has to be told which.
  const of = links.workspaces.length > 0 ? openWorkspace?.name : undefined

  return [
    ...links.workspaces.map((link) => page(`workspace:${link.id}`, link)),
    ...links.work.map((link) =>
      link.key === "plan" || link.key === "standards" || link.key === "teams"
        ? page(`${link.key}:${openWorkspace?.id}`, link, of)
        : page(link.key, link)
    ),
    ...(links.inbox ? [page("inbox", links.inbox)] : []),
    ...links.supervisors.map((link) =>
      page(
        supervisorKeys.get(link.href) ?? `group:${lastPart(link.href)}`,
        link
      )
    ),
    ...links.finance.map((link) =>
      page(link.href === PAYMENTS_PATH ? "payments" : "vouchers", link)
    ),
    ...links.imhogen.flatMap((link) => {
      const key = imhogenKeys.get(link.href)

      return key ? [page(key, link)] : []
    }),
  ]
}

// The pages and the screens of a project that this person may open now: what its menu has as
// a link. A phase's own page goes by the name of the phase.
export function pagesOfProject(
  projectId: string,
  { links, tree }: { links: readonly ProjectLink[]; tree: PhaseTree }
): KeptPage[] {
  const pages = links.map((link) => page(link.key, link))

  for (const phase of tree.workbooks) {
    const { ring, word } = shownStateOf("phase", phase.state)

    if (phase.page) {
      pages.push({
        ...page(`phase:${phase.id}`, {
          href: phase.page.href,
          label: phase.title,
        }),
        ring: { is: ring, word },
      })
    }

    if (phase.morePages?.some(({ open }) => open)) {
      pages.push(
        page("thesis", { href: thesisPath(projectId), label: "Thesis" })
      )
    }

    for (const { toolId, name, state, open } of phase.tools) {
      if (open) {
        const shown = shownStateOf("screen", state)

        pages.push({
          kind: "screen",
          key: toolId,
          href: toolPath(projectId, toolId),
          label: toolTitle({ toolId, name }),
          ring: { is: shown.ring, word: shown.word },
        })
      }
    }
  }

  return pages.map((each) => ({ ...each, projectId }))
}
