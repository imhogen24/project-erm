import { DownloadSimpleIcon, FilePdfIcon } from "@phosphor-icons/react/ssr"

import { Button } from "@imhogen/ui/components/ui/button"
import { cn } from "@imhogen/ui/lib/utils"

// A PDF file sent to a recipient, such as an approved invoice, payment receipt or an
// official email's attachment: its file name, with View to open it in a new tab and
// Download to save it. Pass `inBox` when it sits inside a `TableBox`.
export function InvoiceFile({
  label = "Approved invoice",
  fileName,
  href,
  downloadHref,
  inBox = false,
}: {
  label?: string
  fileName: string
  href: string
  downloadHref: string
  inBox?: boolean
}) {
  return (
    <section
      aria-label={label}
      className={cn(
        "flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between",
        !inBox && "border border-foreground/20"
      )}
    >
      <p className="flex min-w-0 items-center gap-2 text-sm font-medium">
        <FilePdfIcon aria-hidden className="size-5 shrink-0" />
        <span className="min-w-0 truncate" title={fileName}>
          {fileName}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <a href={href} target="_blank" rel="noreferrer">
            View
          </a>
        </Button>
        <Button asChild size="sm">
          <a href={downloadHref} download={fileName}>
            <DownloadSimpleIcon aria-hidden />
            Download
          </a>
        </Button>
      </div>
    </section>
  )
}
