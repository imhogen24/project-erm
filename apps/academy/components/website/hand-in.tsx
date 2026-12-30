import { cn } from "@imhogen/ui/lib/utils"
import { reportPages } from "@/components/website/report-pages"
import { SampleReport } from "@/components/website/sample-report"
import {
  PortfolioScene,
  ThesisScene,
} from "@/components/website/scenes/hand-in-scenes"
import { handInShown } from "@/lib/website"

const SHEET =
  "look-light relative flex flex-col overflow-hidden rounded-(--look-radius) p-(--look-pad) md:h-[36rem]"

const Statement = ({ children }: { children: string }) => (
  <div className="relative flex max-w-[27rem] flex-col items-start gap-4">
    <h3 className="look-statement">{children}</h3>
  </div>
)

// What a team hands in, in large words on the one light surface of the page. One that does
// not work is not drawn, and the other then has the whole width.
export function HandIn() {
  const shown = handInShown()

  return (
    <div
      className={cn("grid gap-2", shown.length > 1 && "lg:grid-cols-[2fr_1fr]")}
    >
      {shown.map(({ key, text }) =>
        key === "thesis" ? (
          <div key={key} className={`${SHEET} h-[37rem]`}>
            <ThesisScene />
            <Statement>{text}</Statement>
            <div className="relative mt-auto">
              <SampleReport pages={reportPages()} />
            </div>
          </div>
        ) : (
          <div key={key} className={`${SHEET} hand-in-warm h-[30rem]`}>
            <PortfolioScene />
            <Statement>{text}</Statement>
          </div>
        )
      )}
    </div>
  )
}
