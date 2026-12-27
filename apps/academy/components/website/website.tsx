import Link from "next/link"

import { Sheet } from "@imhogen/ui/components/sheet"
import { Button } from "@imhogen/ui/components/ui/button"
import { ClosingFeeBox } from "@/components/website/closing-fee-box"
import { ComingSoon } from "@/components/website/coming-soon"
import { ComparisonTable } from "@/components/website/comparison-table"
import { Opening } from "@/components/website/opening"
import { reportPages } from "@/components/website/report-pages"
import { SampleReport } from "@/components/website/sample-report"
import { WebsiteBar } from "@/components/website/website-bar"
import { WebsiteSection } from "@/components/website/website-section"
import { authPage } from "@/lib/auth-page"
import { DEMO_PATH } from "@/lib/project-paths"
import {
  comparePlans,
  compareRoutes,
  handInTiles,
  START_HREF,
  SUPERVISOR_HREF,
} from "@/lib/website"
import { sampleTiles } from "@/lib/website-sample"

const FOOT_LINK =
  "rounded-[var(--radius-control)] underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"

// The public website at /: no database read, no form and no cookie.
export function Website() {
  return (
    <div className="drafting-grid min-h-svh">
      <WebsiteBar />
      <div className="website-width sm:py-6">
        <Sheet>
          <main>
            <Opening />
            <WebsiteSection id="sample" heading="See a real set of screens">
              <ul className="grid gap-4 md:grid-cols-3">
                {sampleTiles.map(({ name, text, href }) => (
                  <li
                    key={name}
                    className="tile link-tile relative flex flex-col gap-2"
                  >
                    <h3 className="text-lg font-medium">
                      <Link href={href} className="stretched-link">
                        {name}
                      </Link>
                    </h3>
                    <p>{text}</p>
                  </li>
                ))}
              </ul>
            </WebsiteSection>
            <WebsiteSection
              id="routes"
              heading="Pick the route that fits your project"
            >
              <ComparisonTable
                label="Routes"
                compares="Route"
                comparison={compareRoutes()}
              />
              <p>
                A phase opens when your supervisor has approved the one before
                it.
              </p>
            </WebsiteSection>
            <WebsiteSection id="supervisors" heading="Supervisors never pay">
              <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                <p className="max-w-2xl text-lg text-pretty">
                  Review all your teams in one list. See which checks passed,
                  comment on the exact row, then approve the phase or send it
                  back.
                </p>
                <Button
                  asChild
                  size="lg"
                  className="shrink-0 sm:self-start lg:self-auto"
                >
                  <Link href={SUPERVISOR_HREF}>Join as a supervisor</Link>
                </Button>
              </div>
            </WebsiteSection>
            <WebsiteSection
              id="plans"
              heading="Start free. Pay once, at the end."
            >
              <ComparisonTable
                label="Plans"
                compares="Plan"
                comparison={comparePlans()}
                actions={{
                  academy_free: (
                    <Button asChild size="sm">
                      <Link href={START_HREF}>Start free</Link>
                    </Button>
                  ),
                }}
              />
              <ClosingFeeBox />
            </WebsiteSection>
            <WebsiteSection
              id="hand-in"
              heading="Leave with a thesis and a portfolio"
            >
              <ul className="grid gap-4 md:grid-cols-2">
                {handInTiles.map(({ name, text, isComing }) => (
                  <li key={name} className="tile flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h3 className="text-lg font-medium">{name}</h3>
                      {isComing && <ComingSoon />}
                    </div>
                    <p>{text}</p>
                  </li>
                ))}
              </ul>
              <SampleReport pages={reportPages()} />
            </WebsiteSection>
          </main>
          <footer className="website-section">
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg">
                <Link href={START_HREF}>Start a design project</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href={SUPERVISOR_HREF}>Join as a supervisor</Link>
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
              <p className="text-muted-foreground sm:mr-auto">
                {authPage.name}
              </p>
              <Link href={DEMO_PATH} className={FOOT_LINK}>
                Sample project
              </Link>
              <Link href="/sign-in" className={FOOT_LINK}>
                Sign in
              </Link>
            </div>
          </footer>
        </Sheet>
      </div>
    </div>
  )
}
