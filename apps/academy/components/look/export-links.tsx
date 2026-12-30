import { DownloadSimpleIcon } from "@phosphor-icons/react/ssr"

import { Button } from "@imhogen/ui/components/ui/button"

// What the open screen can be taken away as. Left out while there is nothing to download.
export type Exports = { pdf?: string; data?: string }

// Export, in the bar at the top and in the phone's Menu: one control with a link for each
// kind, so each is one press. Plain links: the browser downloads the file.
export function LookExport({ pdf, data }: Exports) {
  if (!pdf && !data) {
    return null
  }

  return (
    <div role="group" aria-label="Export" className="look-export">
      {pdf && (
        <Button asChild variant="ghost">
          <a href={pdf} download>
            <DownloadSimpleIcon aria-hidden />
            Export PDF
          </a>
        </Button>
      )}
      {data && (
        <Button asChild variant="ghost">
          <a href={data} download aria-label="Export data">
            Data
          </a>
        </Button>
      )}
    </div>
  )
}

// The room of it in the bar while a screen has nothing to take away yet, so nothing beside it
// moves with the first save.
export const LookExportRoom = () => (
  <div aria-hidden data-empty className="look-export">
    <Button asChild variant="ghost">
      <span>
        <DownloadSimpleIcon />
        Export PDF
      </span>
    </Button>
    <Button asChild variant="ghost">
      <span>Data</span>
    </Button>
  </div>
)
