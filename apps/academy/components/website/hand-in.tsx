import { ComingSoon } from "@/components/website/coming-soon"
import { reportPages } from "@/components/website/report-pages"
import { SampleReport } from "@/components/website/sample-report"
import {
  PortfolioScene,
  ThesisScene,
} from "@/components/website/scenes/hand-in-scenes"
import { handInTiles } from "@/lib/website"

const SHEET =
  "look-light relative flex flex-col overflow-hidden rounded-(--look-radius) p-(--look-pad) md:h-[36rem]"

function Statement({ text, isComing }: { text: string; isComing: boolean }) {
  return (
    <div className="relative flex max-w-[27rem] flex-col items-start gap-4">
      <h3 className="look-statement">{text}</h3>
      {isComing && <ComingSoon />}
    </div>
  )
}

// What a team hands in, in large words on the one light surface of the page.
export function HandIn() {
  const [thesis, portfolio] = handInTiles

  return (
    <div className="grid gap-2 lg:grid-cols-[2fr_1fr]">
      <div className={`${SHEET} h-[37rem]`}>
        <ThesisScene />
        <Statement text={thesis!.text} isComing={thesis!.isComing} />
        <div className="relative mt-auto">
          <SampleReport pages={reportPages()} />
        </div>
      </div>
      <div className={`${SHEET} hand-in-warm h-[30rem]`}>
        <PortfolioScene />
        <Statement text={portfolio!.text} isComing={portfolio!.isComing} />
      </div>
    </div>
  )
}
