import { CopyButton } from "@imhogen/ui/components/copy-button"
import { shownCode } from "@/lib/vouchers"

// A code to hand on, in groups of four, with its Copy button.
export function VoucherCode({ code }: { code: string }) {
  const shown = shownCode(code)

  return (
    <span className="flex flex-wrap items-center gap-x-3">
      <span className="font-medium text-foreground tabular-nums">{shown}</span>
      <CopyButton text={shown} label={`the code ${shown}`} />
    </span>
  )
}
