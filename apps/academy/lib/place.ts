import type { PhaseTree } from "@/lib/phase-tree"
import type { ShownPhaseState } from "@/lib/phase-state"

// Where a page stands, for the slim bar over it: the page of the menu it is, or is under,
// and the phase that page belongs to.
export type Place = {
  phase?: {
    // "P1 Brief and specifications", as its number and its name.
    title: string
    code: string
    name: string
    href: string
    state: ShownPhaseState
  }
  page: { href: string; label: string }
}

// Finds an address in the phases of a project, then among the other links of its menu. An
// address the menu does not have, such as that of a new project, gives nothing.
export function placeOf(
  current: string,
  {
    links,
    phases,
    toolPath,
  }: {
    links: readonly { href: string; label: string }[]
    phases?: PhaseTree
    toolPath?: (toolId: string) => string
  }
): Place | undefined {
  for (const phase of phases?.workbooks ?? []) {
    const pages = [
      ...(phase.page ? [phase.page] : []),
      ...(phase.morePages ?? []),
      ...phase.tools.map(({ toolId, name }) => ({
        href: toolPath?.(toolId) ?? "",
        label: name,
      })),
    ]

    const page = pages.find(({ href }) => href === current)

    if (page && phase.page) {
      return {
        phase: {
          title: phase.title,
          code: phase.title.slice(0, -phase.label.length).trim(),
          name: phase.label,
          href: phase.page.href,
          state: phase.state,
        },
        page: { href: page.href, label: page.label },
      }
    }
  }

  const page = links.find(({ href }) => href === current)

  return page && { page: { href: page.href, label: page.label } }
}
