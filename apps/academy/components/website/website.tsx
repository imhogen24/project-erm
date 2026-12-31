import { ArrowRightIcon } from "@phosphor-icons/react/ssr"
import type { ReactNode } from "react"

import { LookCaption, LookCell, LookFrame } from "@/components/look/frame"
import { Button } from "@imhogen/ui/components/ui/button"
import { LookLink } from "@/components/look/look-link"
import { LookHeading, LookSection } from "@/components/look/section"
import { MachineParts } from "@/components/website/machine/machine"
import { HandIn } from "@/components/website/hand-in"
import { PlansSection } from "@/components/website/plans-section"
import { RouteList } from "@/components/website/route-list"
import { ApprovalScene } from "@/components/website/scenes/approval-scene"
import { ChecksScene } from "@/components/website/scenes/checks-scene"
import { ConceptsScene } from "@/components/website/scenes/concepts-scene"
import { MachinePhasesScene } from "@/components/website/scenes/machine-phases-scene"
import { MentionScene } from "@/components/website/scenes/mention-scene"
import { OpeningScene } from "@/components/website/scenes/opening-scene"
import { RequirementScene } from "@/components/website/scenes/requirement-scene"
import { WebsitePage } from "@/components/website/website-page"
import { exploreLink, START_HREF, SUPERVISOR_HREF } from "@/lib/website"
import { readPictures, type Pictures } from "@/lib/website-pictures"
import {
  sampleName,
  samplePieces,
  sampleStatusHref,
  type Piece,
} from "@/lib/website-sample"

function Opening(pictures: Pictures) {
  return (
    <div className="look-width overflow-x-clip pt-16 pb-(--look-section) md:pt-24">
      <div className="look-text relative z-2">
        <LookHeading as="h1" className="max-w-[42rem]">
          Your final-year engineering project, from first brief to thesis
        </LookHeading>
        <div data-size="large" className="look-line mt-8 md:mt-10">
          <Button asChild>
            <LookLink href={START_HREF}>Start Project</LookLink>
          </Button>
          <Button asChild variant="secondary">
            <LookLink href={exploreLink.href} aria-label={exploreLink.says}>
              {exploreLink.name}
            </LookLink>
          </Button>
        </div>
      </div>
      <div className="mt-6 lg:mt-24">
        <OpeningScene {...pictures} />
      </div>
      <div className="look-text">
        <div className="look-caption-row relative">
          <p className="look-caption">
            <span className="look-name">Sample project.</span> {sampleName}
          </p>
          <LookLink href={sampleStatusHref} className="look-arrow look-focus">
            <ArrowRightIcon aria-hidden className="size-4" />
            <span className="sr-only">Open the sample&apos;s open phase</span>
          </LookLink>
        </div>
      </div>
    </div>
  )
}

// A scene over its caption, which leads to the same thing in the sample project.
function SceneCell({
  piece: { name, text, link, href },
  isWide,
  className,
  children,
}: {
  piece: Piece
  isWide?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <LookCell className={className}>
      {children}
      <LookCaption name={name} link={{ href, label: link }} isWide={isWide}>
        {text}
      </LookCaption>
    </LookCell>
  )
}

// The public website at /: no form and no cookie, and of the database only whether there is a
// quote, which the page asks. The top level waits
// for the sample's data, so everything under it is drawn at once.
export async function Website({ hasQuotes }: { hasQuotes: boolean }) {
  const pictures = await readPictures()
  const { specification, scores, checks, comment, approval } = samplePieces

  return (
    <WebsitePage hasQuotes={hasQuotes}>
      <MachineParts />
      <Opening {...pictures} />
      <MachinePhasesScene />
      <LookSection
        id="routes"
        heading="Which route is yours?"
        second="It depends on what you start from."
      >
        <RouteList />
      </LookSection>
      <LookSection
        id="sample"
        heading="Decide with numbers."
        second="Your supervisor can check every one."
      >
        <LookFrame className="lg:grid-cols-[2fr_1fr]">
          <SceneCell piece={scores}>
            <ConceptsScene scores={pictures.scores} />
          </SceneCell>
          <SceneCell piece={specification}>
            <RequirementScene />
          </SceneCell>
        </LookFrame>
      </LookSection>
      <LookSection
        id="supervisors"
        heading="Supervisors never pay."
        second="Check, comment and approve in one place."
      >
        <LookFrame className="lg:grid-cols-2">
          <SceneCell piece={checks}>
            <ChecksScene />
          </SceneCell>
          <SceneCell piece={comment}>
            <MentionScene comment={pictures.comment} />
          </SceneCell>
          <SceneCell piece={approval} isWide className="lg:col-span-2">
            <ApprovalScene />
          </SceneCell>
          <LookCell className="justify-between gap-6 p-(--look-pad) sm:flex-row sm:items-center lg:col-span-2">
            <p className="look-caption">
              <span className="look-name">Your teams.</span> Review all of them
              in one list, with one free account.
            </p>
            <Button
              asChild
              variant="secondary"
              className="self-start sm:self-auto"
            >
              <LookLink href={SUPERVISOR_HREF}>Supervisor account</LookLink>
            </Button>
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
      <PlansSection />
      <section
        aria-labelledby="start-heading"
        className="look-width flex flex-col items-center py-32 text-center md:py-56"
      >
        <h2 id="start-heading" className="look-closing">
          Start with a brief.
          <br /> Finish with a thesis.
        </h2>
        <div data-size="large" className="look-line mt-10 justify-center">
          <Button asChild>
            <LookLink href={START_HREF}>Start Project</LookLink>
          </Button>
          <Button asChild variant="secondary">
            <LookLink href={SUPERVISOR_HREF}>Supervisor account</LookLink>
          </Button>
        </div>
      </section>
    </WebsitePage>
  )
}
