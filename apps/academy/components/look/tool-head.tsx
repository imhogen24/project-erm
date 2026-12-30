import { CaretDownIcon, DownloadSimpleIcon } from "@phosphor-icons/react/ssr"
import type { ReactNode } from "react"

import type { ToolState } from "@imhogen/engine/projects/projects"
import { BackLink } from "@imhogen/ui/components/back-link"
import type { Fact } from "@imhogen/ui/components/record-top-bar"
import { Button } from "@imhogen/ui/components/ui/button"
import { LookChip } from "@/components/look/panel"
import { LookState } from "@/components/look/state"

const FactWords = ({ fact: { value, badge } }: { fact: Fact }) => (
  <dd className="look-tool-words">
    {value && <span className="look-ink-full">{value}</span>}
    {badge && <span>{badge}</span>}
  </dd>
)

// A plain link: the browser downloads the file.
const ExportPdf = ({ href }: { href: string }) => (
  <Button asChild variant="secondary">
    <a href={href} download>
      <DownloadSimpleIcon aria-hidden />
      Export PDF
    </a>
  </Button>
)

// The head of a screen of a phase, which is the head of every page: the way back, the title,
// what can be done at its right, and one line of facts that begins with the state. On a wide
// window it stays in view, and the line has the document control too. Below that the
// control folds away behind a row to tap, and the project is named, as no menu names it.
export function LookToolHead({
  title,
  titleAs: Title = "h1",
  state,
  back,
  project,
  isAlone = false,
  iteration,
  control,
  action,
  exportHref,
  exportMenu,
}: {
  title: string
  // On /design, where it is an example and not the page's own.
  titleAs?: "h1" | "h4"
  state: ToolState
  back: { href: string; name: string }
  project: { name: string; route: string; code?: string }
  // On a page whose menu does not name the project, as for a client: it is always there.
  isAlone?: boolean
  // 1, and one more for every time the phase was sent back.
  iteration?: number
  // The facts of the document control. Empty for whoever gets none.
  control: Fact[]
  action?: ReactNode
  // Left out while there is nothing to download. For whoever gets only the PDF.
  exportHref?: string
  // For whoever gets every file: ExportMenu, in the place of that button.
  exportMenu?: ReactNode
}) {
  return (
    <header
      aria-label="Document control"
      className="page-sheet-head look-tool-head @container"
    >
      <BackLink href={back.href}>{back.name}</BackLink>
      <div className="look-tool-title">
        <Title className="look-page-title">{title}</Title>
        {(action || exportHref || exportMenu) && (
          <div className="look-line look-tool-actions">
            {action}
            {exportMenu ?? (exportHref && <ExportPdf href={exportHref} />)}
          </div>
        )}
        <div className="look-facts look-tool-facts">
          <LookState kind="screen" is={state} />
          {iteration !== undefined && (
            <LookChip className="tabular-nums">Iteration {iteration}</LookChip>
          )}
          <span className="look-tool-project" data-alone={isAlone}>
            <span className="[overflow-wrap:anywhere]">{project.name}</span>
            <span>{project.route}</span>
            {project.code && (
              <span className="tabular-nums">{project.code}</span>
            )}
          </span>
          {control.length > 0 && (
            <dl className="look-tool-control">
              {control.map((fact) => (
                <div key={fact.label}>
                  <dt>{fact.label}</dt>
                  <FactWords fact={fact} />
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
      {control.length > 0 && (
        <details className="look-tool-fold">
          <summary>
            Document control
            <CaretDownIcon aria-hidden className="look-icon" />
          </summary>
          <dl>
            {control.map((fact) => (
              <div key={fact.label}>
                <dt>{fact.label}</dt>
                <FactWords fact={fact} />
              </div>
            ))}
          </dl>
        </details>
      )}
    </header>
  )
}
