import { CheckIcon, LockSimpleIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"

import { SignInDrawing } from "@imhogen/ui/components/sign-in-art"
import { Button } from "@imhogen/ui/components/ui/button"
import { DEMO_PATH } from "@/lib/project-paths"
import { START_HREF } from "@/lib/website"
import { sampleName, sampleStatusHref, statusLines } from "@/lib/website-sample"

// Where the sample project stands, as the title block of the drawing it lies on.
function SampleStatus() {
  return (
    <div className="link-tile relative border border-[var(--rule)] bg-background">
      <h2 className="border-b border-[var(--rule)] px-4 py-3 text-base font-medium">
        <Link href={sampleStatusHref} className="stretched-link">
          {sampleName}
        </Link>
      </h2>
      <ul>
        {statusLines().map(({ name, state, text }) => (
          <li
            key={name}
            className="flex flex-col gap-2 px-4 py-3 not-last:border-b not-last:border-foreground/20"
          >
            <span className="text-sm">{name}</span>
            <span className="status-chip w-fit">
              {state === "approved" && (
                <CheckIcon
                  aria-hidden
                  weight="bold"
                  className="size-3.5 text-primary"
                />
              )}
              {state === "not_open" && (
                <LockSimpleIcon aria-hidden className="size-3.5" />
              )}
              {text}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Opening() {
  return (
    <div className="grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <div className="website-opening flex flex-col justify-center gap-6">
        <h1 className="text-4xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-5xl xl:text-6xl">
          Your final-year project, from first brief to thesis
        </h1>
        <p className="max-w-xl text-lg text-pretty">
          Academy takes your team through every step of an engineering project.
          Your supervisor approves each phase before the next one opens, so
          mistakes are found on paper and not in the workshop.
        </p>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <Button asChild size="lg">
            <Link href={START_HREF}>Start a design project</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href={DEMO_PATH}>Explore the sample project</Link>
          </Button>
        </div>
      </div>
      <div className="relative flex flex-col justify-end overflow-hidden border-t border-[var(--rule)] bg-muted/40 p-5 sm:p-10 lg:border-t-0 lg:border-l lg:p-8">
        <SignInDrawing className="mx-auto -mb-10 hidden h-80 w-auto lg:block" />
        <SampleStatus />
      </div>
    </div>
  )
}
