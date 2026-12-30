import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { Metadata } from "next"
import Image from "next/image"

import { PictureView } from "@imhogen/ui/components/picture-view"
import { LookDetail, LookDetails } from "@/components/look/details"
import { LookFace } from "@/components/look/face"
import {
  LookEntry,
  LookEntryName,
  LookEntryState,
  LookList,
} from "@/components/look/list"
import { LookPage } from "@/components/look/page"
import { LookChip } from "@/components/look/panel"
import { LookPart } from "@/components/look/part"
import { LookRing } from "@/components/look/ring"
import { authPage } from "@/lib/auth-page"
import { shownResultNames, teamOf } from "@/lib/portfolio"
import { publicPicturePath } from "@/lib/project-paths"
import { enterPortfolio } from "@/lib/public-portfolio"

type Props = { params: Promise<{ code: string }> }

// Whoever may not see the page gets no title either.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { shown } = await enterPortfolio((await params).code)

  return {
    title: `${shown.title} · IMHOGEN Academy`,
    robots: { index: false, follow: false },
  }
}

// One finished project for anyone who has its link, such as an employer. It says only
// what `readPublicPortfolio` gives. Its links are ordinary ones and not the router's,
// which would keep a copy of a page that can be withdrawn.
export default async function Page({ params }: Props) {
  const { code } = await params
  const { shown, backTo } = await enterPortfolio(code)

  return (
    <LookPage
      above={
        // eslint-disable-next-line @next/next/no-html-link-for-pages -- the router would keep a copy of a page that can be withdrawn
        <a href="/" className="flex min-h-11 w-fit items-center rounded-md">
          <Image
            src="/logo.png"
            alt={authPage.name}
            width={128}
            height={31}
            priority
            className="h-auto w-28 lg:w-32"
          />
        </a>
      }
    >
      <article className="look-show">
        {backTo && (
          <div
            role="status"
            className="note-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm"
          >
            <p className="font-medium">
              Private. Only people on this project can see this page.
            </p>
            <a href={backTo} className="look-text-link">
              Back to Portfolio
            </a>
          </div>
        )}
        <header className="look-show-head">
          <h1>{shown.title}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <LookChip className="h-auto min-h-7 py-1 whitespace-normal">
              {shown.route}
            </LookChip>
            <LookChip>
              <LookRing part={1} />
              Approved project
            </LookChip>
            {shown.finishedOn && (
              <span className="px-1.5 text-sm">
                Final approval {shownDay(shown.finishedOn)}
              </span>
            )}
          </div>
        </header>
        <div className="look-overview">
          {shown.pictures.length > 0 && (
            <LookPart title="Pictures">
              <ul className="look-show-pictures">
                {shown.pictures.map(({ id, caption }) => (
                  <li key={id} className="look-gallery">
                    <PictureView
                      src={publicPicturePath(code, id)}
                      label={caption}
                    />
                    <p>{caption}</p>
                  </li>
                ))}
              </ul>
            </LookPart>
          )}
          <div className="look-columns">
            <div className="look-parts">
              {shown.about !== "" && (
                <LookPart title="About the project">
                  <p className="look-letter-body px-2 pt-1">{shown.about}</p>
                </LookPart>
              )}
              <LookPart title="Phases">
                <LookList
                  label="Phases"
                  columns={["Phase", "Result"]}
                  widths="minmax(0, 1fr) max-content"
                >
                  {shown.phases.map(({ name, result, day }) => (
                    <LookEntry key={name}>
                      <LookEntryName
                        sign={
                          <LookRing
                            part={result && result !== "skipped" ? 1 : 0}
                            isSkipped={result === "skipped"}
                          />
                        }
                      >
                        {name}
                      </LookEntryName>
                      <LookEntryState>
                        <span className="flex flex-wrap justify-end gap-x-4 text-end">
                          {result ? shownResultNames[result] : "-"}
                          {day && (
                            <span className="whitespace-nowrap tabular-nums">
                              {shownDay(day)}
                            </span>
                          )}
                        </span>
                      </LookEntryState>
                    </LookEntry>
                  ))}
                </LookList>
              </LookPart>
            </div>
            <div className="look-parts">
              <LookPart title="Project">
                <LookDetails>
                  <LookDetail label="Kind of project">{shown.kind}</LookDetail>
                  <LookDetail label="Where">{shown.where}</LookDetail>
                </LookDetails>
              </LookPart>
              <LookPart title="Team" note={teamOf(shown.students)}>
                {shown.team.length > 0 && (
                  <LookList
                    label="Team"
                    columns={["Name and role"]}
                    widths="minmax(0, 1fr)"
                  >
                    {shown.team.map(({ name, roles }, index) => (
                      <LookEntry key={index}>
                        <LookEntryName
                          sign={<LookFace name={name} />}
                          under={roles.join(", ")}
                        >
                          {name}
                        </LookEntryName>
                      </LookEntry>
                    ))}
                  </LookList>
                )}
              </LookPart>
              {shown.supervisor !== undefined && (
                <LookPart title="Supervisor">
                  <div className="look-entry">
                    <span className="look-entry-name">
                      <LookFace name={shown.supervisor} />
                      <span className="look-entry-title">
                        {shown.supervisor}
                      </span>
                    </span>
                  </div>
                </LookPart>
              )}
            </div>
          </div>
        </div>
      </article>
    </LookPage>
  )
}
