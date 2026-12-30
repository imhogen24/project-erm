import { fileReference } from "@imhogen/engine/fields/file-reference"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { LinkIcon } from "@phosphor-icons/react/ssr"

import { BackLink } from "@imhogen/ui/components/back-link"
import { CopyButton } from "@imhogen/ui/components/copy-button"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { PictureView } from "@imhogen/ui/components/picture-view"
import { Button } from "@imhogen/ui/components/ui/button"
import { AppFrame } from "@/components/app-frame"
import { LookBlock, LookNothing } from "@/components/look/block"
import { LookFace } from "@/components/look/face"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
import { LookPanel } from "@/components/look/panel"
import { LookGroup } from "@/components/look/rows"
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
    <LookBlock title="Names on the page">
      <LookList
        label="Names on the page"
        columns={{
          name: "Name and role",
          facts: ["On the page"],
          action: mayChangeName ? "Change" : undefined,
        }}
        template={`minmax(12rem, 1fr) max-content${mayChangeName ? " minmax(max-content, 8rem)" : ""}`}
      >
        {people.map((person) => (
          <LookListRow
            key={person.id}
            name={
              <LookListName
                label="Name and role"
                lead={<LookFace name={person.name} size="large" />}
              >
                <span className="look-list-title">{person.name}</span>
                <span>{rolesOf(person)}</span>
              </LookListName>
            }
            facts={
              <LookListFact label="On the page">
                <span
                  className={person.hasAgreed ? "text-foreground" : undefined}
                >
                  {person.hasAgreed ? "Name shown" : "Name not shown"}
                </span>
              </LookListFact>
            }
            action={
              mayChangeName && (
                <LookListAction label="Change">
                  {person.isMe && (
                    <OwnName
                      projectId={projectId}
                      isShown={person.hasAgreed}
                      shownAs={`${person.name}, ${rolesOf(person)}`}
                    />
                  )}
                </LookListAction>
              )
            }
          />
        ))}
      </LookList>
    </LookBlock>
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
            <LookGroup title="What the page shows">
              <div className="look-page gap-6! pt-1">
                <LookBlock
                  title="About the project"
                  level={3}
                  end={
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
                    <p className="look-words max-w-[70ch] whitespace-pre-line">
                      {about}
                    </p>
                  ) : (
                    <LookNothing title="No text yet" />
                  )}
                </LookBlock>
                <LookBlock
                  title="Pictures"
                  level={3}
                  count={pictures.length || undefined}
                  end={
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
                    <ol className="look-gallery look-words grid gap-5 text-muted-foreground @2xl:grid-cols-2">
                      {pictures.map(({ id, caption, source }) => (
                        <li key={id} className="flex min-w-0 flex-col gap-2">
                          <PictureView
                            src={publicPicturePath(code, id)}
                            label={caption}
                          />
                          <span className="[overflow-wrap:anywhere]">
                            <span className="text-foreground">{caption}</span>
                            <span className="block">{source}</span>
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <LookNothing
                      title={
                        isLeader && offered.length === 0
                          ? "The approved work has no drawings"
                          : "No pictures yet"
                      }
                    />
                  )}
                </LookBlock>
              </div>
            </LookGroup>
            <div className="look-page">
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
