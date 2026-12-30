import { fileReference } from "@imhogen/engine/fields/file-reference"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { LinkIcon } from "@phosphor-icons/react/ssr"

import { BackLink } from "@imhogen/ui/components/back-link"
import { CopyButton } from "@imhogen/ui/components/copy-button"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { PictureView } from "@imhogen/ui/components/picture-view"
import { Button } from "@imhogen/ui/components/ui/button"
import { AppFrame } from "@/components/app-frame"
import { LookUnder } from "@/components/look/details"
import { LookFace } from "@/components/look/face"
import {
  LookEntry,
  LookEntryAction,
  LookEntryFact,
  LookEntryName,
  LookList,
} from "@/components/look/list"
import { LookPanel } from "@/components/look/panel"
import { LookPart } from "@/components/look/part"
import { EditAbout } from "@/components/portfolio/edit-about"
import { EditPictures } from "@/components/portfolio/edit-pictures"
import {
  OwnName,
  SharePortfolio,
  StopSharing,
} from "@/components/portfolio/portfolio-buttons"
import { TemplateReuseBox } from "@/components/portfolio/template-reuse"
import { dayOf } from "@/lib/project-calendar"
import {
  portfolioPath,
  projectPath,
  publicPicturePath,
  publicPortfolioPath,
} from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { roleNames } from "@/lib/role-names"
// The tools, whose approved drawings may be picked.
import "@/lib/tools"
import { linkTo } from "@/server/email/queued-email"
import {
  readPortfolio,
  type PortfolioView,
} from "@/server/portfolio/read-portfolio"

const SHOWS_ID = "what-the-page-shows"

const rolesOf = ({ roles }: PortfolioView["people"][number]) =>
  roles.map((role) => roleNames[role]).join(", ")

function NamesBox({
  projectId,
  people,
  mayChangeName,
}: Pick<PortfolioView, "people"> & {
  projectId: string
  mayChangeName: boolean
}) {
  return (
    <LookPart title="Names on the page">
      <LookList
        label="Names on the page"
        columns={[
          "Name and role",
          "On the page",
          ...(mayChangeName ? ["Change"] : []),
        ]}
        widths={`minmax(12rem, 1fr) max-content${mayChangeName ? " minmax(max-content, 8rem)" : ""}`}
      >
        {people.map((person) => (
          <LookEntry key={person.id}>
            <LookEntryName
              sign={<LookFace name={person.name} />}
              under={rolesOf(person)}
            >
              {person.name}
            </LookEntryName>
            <LookEntryFact
              isStrong={person.hasAgreed}
              className="whitespace-nowrap"
            >
              {person.hasAgreed ? "Name shown" : "Name not shown"}
            </LookEntryFact>
            {mayChangeName && (
              <LookEntryAction>
                {person.isMe && (
                  <OwnName
                    projectId={projectId}
                    isShown={person.hasAgreed}
                    shownAs={`${person.name}, ${rolesOf(person)}`}
                  />
                )}
              </LookEntryAction>
            )}
          </LookEntry>
        ))}
      </LookList>
    </LookPart>
  )
}

// The portfolio page of a finished project from the team's side: whether it is shared,
// who is named on it, and what the leader puts on it.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)

  const {
    code,
    about,
    revision,
    sharedAt,
    pictures,
    people,
    isLeader,
    isOnPage,
    mayHideName,
    reuse,
    offered,
  } = await orNotFound(
    readPortfolio({ ctx: await myContext(), input: { projectId } })
  )

  const address = linkTo(publicPortfolioPath(code))

  return (
    <AppFrame project={opened} current={portfolioPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Portfolio"
        below={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
            <span className="status-chip w-fit">
              {sharedAt ? "Shared" : "Private"}
            </span>
            {sharedAt && <span>Since {shownDay(dayOf(sharedAt))}</span>}
          </div>
        }
        actions={
          <>
            <Button asChild variant="outline">
              {/* A full load, so the router keeps no copy of a page that can be
                  withdrawn. */}
              <a id="view-portfolio" href={publicPortfolioPath(code)}>
                View page
              </a>
            </Button>
            {sharedAt
              ? isOnPage && (
                  <StopSharing projectId={projectId} mayShare={isLeader} />
                )
              : isLeader && <SharePortfolio projectId={projectId} />}
          </>
        }
      >
        <div className="look-overview">
          {sharedAt && (
            <LookPanel
              step={3}
              role="region"
              aria-label="Link"
              className="flex items-center gap-3 py-2 pr-2 pl-4 text-sm"
            >
              <LinkIcon aria-hidden className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere] text-foreground">
                {address}
              </span>
              <CopyButton text={address} label="the link" />
            </LookPanel>
          )}
          <div className="look-columns">
            <section aria-labelledby={SHOWS_ID} className="look-group">
              <h2 id={SHOWS_ID} className="look-group-title">
                What the page shows
              </h2>
              <div className="look-parts gap-6!">
                <LookPart
                  title="About the project"
                  level={3}
                  action={
                    isLeader && (
                      <EditAbout
                        projectId={projectId}
                        revision={revision}
                        text={about ?? opened.details.problemStatement}
                      />
                    )
                  }
                >
                  {about ? (
                    <p className="look-part-words max-w-[70ch] whitespace-pre-line">
                      {about}
                    </p>
                  ) : (
                    <EmptyState
                      size="inline"
                      className="px-2 py-3"
                      title="No text yet"
                    />
                  )}
                </LookPart>
                <LookPart
                  title="Pictures"
                  level={3}
                  count={pictures.length || undefined}
                  action={
                    isLeader &&
                    offered.length > 0 && (
                      <EditPictures
                        projectId={projectId}
                        revision={revision}
                        pictures={pictures.map(({ fileId, caption }) => ({
                          picture: fileId,
                          caption,
                        }))}
                        options={offered.map(({ fileId, name, recordId }) => ({
                          fileId,
                          name,
                          src: `/api/files/${recordId}?ref=${encodeURIComponent(fileReference(fileId))}&content=1`,
                        }))}
                      />
                    )
                  }
                >
                  {pictures.length > 0 ? (
                    <ol className="look-gallery grid gap-5 px-2 pt-1 @2xl:grid-cols-2">
                      {pictures.map(({ id, caption, source }) => (
                        <li key={id} className="flex min-w-0 flex-col gap-2">
                          <PictureView
                            src={publicPicturePath(code, id)}
                            label={caption}
                          />
                          <span className="[overflow-wrap:anywhere]">
                            <span className="text-foreground">{caption}</span>
                            <LookUnder>{source}</LookUnder>
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <EmptyState
                      size="inline"
                      className="px-2 py-3"
                      title={
                        isLeader && offered.length === 0
                          ? "The approved work has no drawings"
                          : "No pictures yet"
                      }
                    />
                  )}
                </LookPart>
              </div>
            </section>
            <div className="look-parts">
              <NamesBox
                projectId={projectId}
                people={people}
                mayChangeName={isOnPage || mayHideName}
              />
              <TemplateReuseBox projectId={projectId} reuse={reuse} />
            </div>
          </div>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
