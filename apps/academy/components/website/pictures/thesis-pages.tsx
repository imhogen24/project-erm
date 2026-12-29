import type { ReportPage } from "@/components/website/report-pages"

import { cn } from "@imhogen/ui/lib/utils"

// The first pages of the sample report side by side, as white paper cut off at the foot,
// and at the right where a page is wide.
export function ThesisPages({ pages }: { pages: ReportPage[] }) {
  return (
    <div className="flex h-80 gap-4 overflow-hidden pt-10 pl-(--look-pad) md:h-[28rem] md:gap-6 md:pt-14">
      {pages.map(({ name, content }, index) => (
        <div
          key={name}
          className={cn(
            "report-page flex h-[30rem] w-72 shrink-0 flex-col p-6 md:w-88 md:p-8",
            index === 2 && "md:w-[52rem]"
          )}
        >
          {content}
        </div>
      ))}
    </div>
  )
}
