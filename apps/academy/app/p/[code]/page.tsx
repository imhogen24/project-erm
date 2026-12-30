import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { Metadata } from "next"
import Image from "next/image"

import { PictureView } from "@imhogen/ui/components/picture-view"
import { LookBlock } from "@/components/look/block"
import { LookDetail, LookDetails } from "@/components/look/details"
import { LookFace } from "@/components/look/face"
import {
  LookList,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { LookPage } from "@/components/look/page"
import { LookChip } from "@/components/look/panel"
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
            <LookBlock title="Pictures">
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
            </LookBlock>
          )}
          <div className="look-columns">
            <div className="look-page">
              {shown.about !== "" && (
                <LookBlock title="About the project">
                  <p className="look-letter-body px-2">{shown.about}</p>
                </LookBlock>
              )}
              <LookBlock title="Phases">
                <LookList
                  label="Phases"
                  columns={{ name: "Phase", state: "Result" }}
                  template="minmax(0, 1fr) max-content"
                  className="look-list-signs"
                >
                  {shown.phases.map(({ name, result, day }) => (
                    <LookListRow
                      key={name}
                      name={
                        <LookListName
                          label="Phase"
                          lead={
                            <LookRing
                              part={result && result !== "skipped" ? 1 : 0}
                              isSkipped={result === "skipped"}
                            />
                          }
                        >
                          <span className="look-list-title">{name}</span>
                        </LookListName>
                      }
                      state={
                        <LookListState label="Result">
                          <span className="flex flex-wrap justify-end gap-x-4 text-end">
                            {result ? shownResultNames[result] : "-"}
                            {day && (
                              <span className="whitespace-nowrap tabular-nums">
                                {shownDay(day)}
                              </span>
                            )}
                          </span>
                        </LookListState>
                      }
                    />
                  ))}
                </LookList>
              </LookBlock>
            </div>
            <div className="look-page">
              <LookBlock title="Project">
                <LookDetails>
                  <LookDetail label="Kind of project">{shown.kind}</LookDetail>
                  <LookDetail label="Where">{shown.where}</LookDetail>
                </LookDetails>
              </LookBlock>
              <LookBlock
                title="Team"
                end={
                  <span className="look-block-note">
                    {teamOf(shown.students)}
                  </span>
                }
              >
                {shown.team.length > 0 && (
                  <LookList
                    label="Team"
                    columns={{ name: "Name and role" }}
                    template="minmax(0, 1fr)"
                  >
                    {shown.team.map(({ name, roles }, index) => (
                      <LookListRow
                        key={index}
                        name={
                          <LookListName
                            label="Name and role"
                            lead={<LookFace name={name} size="large" />}
                          >
                            <span className="look-list-title">{name}</span>
                            <span>{roles.join(", ")}</span>
                          </LookListName>
                        }
                      />
                    ))}
                  </LookList>
                )}
              </LookBlock>
              {shown.supervisor !== undefined && (
                <LookBlock title="Supervisor">
                  <LookList
                    label="Supervisor"
                    columns={{ name: "Name" }}
                    template="minmax(0, 1fr)"
                  >
                    <LookListRow
                      name={
                        <LookListName
                          label="Name"
                          lead={
                            <LookFace name={shown.supervisor} size="large" />
                          }
                        >
                          <span className="look-list-title">
                            {shown.supervisor}
                          </span>
                        </LookListName>
                      }
                    />
                  </LookList>
                </LookBlock>
              )}
            </div>
          </div>
        </div>
      </article>
    </LookPage>
  )
}
