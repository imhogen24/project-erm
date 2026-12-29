import { ArrowRightIcon } from "@phosphor-icons/react/ssr"
import type { ReactNode } from "react"

import { LookCaption, LookCell, LookFrame } from "@/components/look/frame"
import { LookButton } from "@/components/look/look-button"
import { LookLink } from "@/components/look/look-link"
import { PhaseLine } from "@/components/look/phase-line"
import { LookPicture } from "@/components/look/picture"
import { LookHeading, LookSection } from "@/components/look/section"
import { ComingSoon } from "@/components/website/coming-soon"
import { Approval } from "@/components/website/pictures/approval"
import { ConceptScores } from "@/components/website/pictures/concept-scores"
import { OpenChecks } from "@/components/website/pictures/open-checks"
import { RequirementCards } from "@/components/website/pictures/requirement-cards"
import { RowThread } from "@/components/website/pictures/row-thread"
import { SpecWindow } from "@/components/website/pictures/spec-window"
import { ThesisPages } from "@/components/website/pictures/thesis-pages"
import { PlanCells } from "@/components/website/plan-cells"
import { reportPages } from "@/components/website/report-pages"
import { RouteCells } from "@/components/website/route-cells"
import { SampleReport } from "@/components/website/sample-report"
import { WebsitePage } from "@/components/website/website-page"
import { DEMO_PHASES } from "@/lib/demo-project"
import { DEMO_PATH } from "@/lib/project-paths"
import { handInTiles, START_HREF, SUPERVISOR_HREF } from "@/lib/website"
import { phaseApproval, readPictures } from "@/lib/website-pictures"
import {
  sampleName,
  samplePieces,
  sampleStatusHref,
  type Piece,
} from "@/lib/website-sample"

function Opening() {
  return (
    <>
      <div className="look-width pt-20 md:pt-32">
        <div className="look-text look-enter">
          <LookHeading as="h1" className="max-w-[46rem]">
            Your final-year engineering project, from first brief to thesis
          </LookHeading>
          <p className="look-caption mt-5 max-w-[48rem]">
            Academy takes your team through it phase by phase, and your
            supervisor approves each one.
          </p>
          <div className="mt-8 flex flex-wrap gap-3 md:mt-10">
            <LookButton asChild tone="first">
              <LookLink href={START_HREF}>Start a design project</LookLink>
            </LookButton>
            <LookButton asChild>
              <LookLink href={DEMO_PATH}>Explore the sample project</LookLink>
            </LookButton>
          </div>
        </div>
      </div>
      <div className="look-width look-enter mt-14 pb-(--look-section) [--look-after:120ms] md:mt-18">
        <SpecWindow />
        <div className="look-text relative mt-8 flex items-center justify-between gap-6">
          <p className="look-caption">
            <span className="look-name">Sample project.</span> {sampleName}
          </p>
          <LookLink href={sampleStatusHref} className="look-arrow look-focus">
            <ArrowRightIcon aria-hidden className="size-4" />
            <span className="sr-only">Open the sample&apos;s open phase</span>
          </LookLink>
        </div>
      </div>
    </>
  )
}

// A cell of a real piece of the app over its caption.
function PieceCell({
  piece: { name, text, link, href },
  isWide,
  className,
  pictureClass,
  children,
}: {
  piece: Piece
  // As wide as the frame.
  isWide?: boolean
  className?: string
  pictureClass?: string
  children: ReactNode
}) {
  return (
    <LookCell className={className}>
      <LookPicture className={pictureClass}>{children}</LookPicture>
      <LookCaption name={name} link={{ href, label: link }} isWide={isWide}>
        {text}
      </LookCaption>
    </LookCell>
  )
}

const LEFT_AND_TOP = "pt-10 pl-(--look-pad)"

// The phases of the sample, whose first gate its supervisor has opened.
function SampleLine() {
  const supervisor = phaseApproval().at(-1)!

  return (
    <PhaseLine
      label="The phases of a project"
      phases={DEMO_PHASES.map(({ phase: { number, name }, state }) => ({
        number,
        name,
        state:
          state === "approved"
            ? "approved"
            : state === "open"
              ? "open"
              : "shut",
      }))}
      notes={[
        `In the sample, ${supervisor.name} approved P1 on ${supervisor.date}.`,
        "P3 opens when your supervisor approves P2.",
      ]}
    />
  )
}

function HandIn() {
  const [thesis, portfolio] = handInTiles
  const pages = reportPages()

  return (
    <LookFrame>
      <LookCell>
        <LookPicture>
          <ThesisPages pages={pages.slice(0, 3)} />
        </LookPicture>
        <LookCaption
          isWide
          name={thesis!.name}
          mark={thesis!.isComing && <ComingSoon />}
          className="flex-col items-start border-t border-(--look-line) sm:flex-row sm:items-center"
          end={<SampleReport pages={pages} />}
        >
          {thesis!.text}
        </LookCaption>
      </LookCell>
      <LookCell>
        <LookCaption
          isWide
          name={portfolio!.name}
          mark={portfolio!.isComing && <ComingSoon />}
        >
          {portfolio!.text}
        </LookCaption>
      </LookCell>
    </LookFrame>
  )
}

// The public website at /: no database read, no form and no cookie. The top level waits
// for the sample's data, so everything under it is drawn at once.
export async function Website() {
  const { scores, comment } = await readPictures()

  const { specification, checks, approval } = samplePieces

  return (
    <WebsitePage current="/">
      <Opening />
      <LookSection
        id="routes"
        heading="One phase at a time."
        second="The next one opens when your supervisor approves."
      >
        <SampleLine />
        <div className="mt-16">
          <RouteCells />
        </div>
      </LookSection>
      <LookSection
        id="sample"
        heading="Decide with numbers."
        second="Your supervisor can check every one."
      >
        <LookFrame className="xl:grid-cols-[2fr_1fr]">
          <PieceCell
            piece={samplePieces.scores}
            pictureClass={`${LEFT_AND_TOP} look-fade-foot h-[30rem] overflow-hidden [--look-fade:75%] md:h-[40rem] md:[--look-fade:88%]`}
          >
            <ConceptScores scores={scores} />
          </PieceCell>
          <PieceCell
            piece={specification}
            pictureClass={`${LEFT_AND_TOP} look-fade-foot h-[30rem] overflow-hidden pr-(--look-pad) md:h-[40rem]`}
          >
            <RequirementCards />
          </PieceCell>
        </LookFrame>
      </LookSection>
      <LookSection
        id="supervisors"
        heading="Supervisors never pay."
        second="Check, comment and approve in one place."
      >
        <LookFrame className="xl:grid-cols-[2fr_1fr]">
          <PieceCell
            piece={checks}
            pictureClass="look-fade-head overflow-hidden pt-6 pl-(--look-pad)"
          >
            <OpenChecks />
          </PieceCell>
          <PieceCell
            piece={samplePieces.comment}
            pictureClass={`${LEFT_AND_TOP} overflow-hidden`}
          >
            <RowThread comment={comment} />
          </PieceCell>
          <PieceCell
            piece={approval}
            isWide
            className="xl:col-span-2"
            pictureClass={`${LEFT_AND_TOP} overflow-hidden`}
          >
            <Approval />
          </PieceCell>
          <LookCell className="justify-between gap-6 p-(--look-pad) sm:flex-row sm:items-center xl:col-span-2">
            <p className="look-caption">
              <span className="look-name">Your teams.</span> Review all of them
              in one list, with one free account.
            </p>
            <LookButton asChild className="self-start sm:self-auto">
              <LookLink href={SUPERVISOR_HREF}>Join as a supervisor</LookLink>
            </LookButton>
          </LookCell>
        </LookFrame>
      </LookSection>
      <LookSection
        id="hand-in"
        heading="Hand in a thesis."
        second="Keep a portfolio."
      >
        <HandIn />
      </LookSection>
      <LookSection
        id="plans"
        heading="Start free."
        second="Pay once, at the end."
      >
        <PlanCells />
      </LookSection>
      <section
        aria-labelledby="start-heading"
        className="look-width flex flex-col items-center py-28 text-center md:py-52"
      >
        <h2 id="start-heading" className="look-closing">
          Start your project.
          <br /> Bring your supervisor.
        </h2>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <LookButton asChild tone="first">
            <LookLink href={START_HREF}>Start a design project</LookLink>
          </LookButton>
          <LookButton asChild>
            <LookLink href={SUPERVISOR_HREF}>Join as a supervisor</LookLink>
          </LookButton>
        </div>
      </section>
    </WebsitePage>
  )
}
