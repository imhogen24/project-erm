import { fileReference } from "@imhogen/engine/fields/file-reference"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { ReactNode } from "react"

import { BackLink } from "@imhogen/ui/components/back-link"
import { CopyButton } from "@imhogen/ui/components/copy-button"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { PictureView } from "@imhogen/ui/components/picture-view"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { AppFrame } from "@/components/app-frame"
import { EditAbout } from "@/components/portfolio/edit-about"
import { EditPictures } from "@/components/portfolio/edit-pictures"
import {
  OwnName,
  SharePortfolio,
  StopSharing,
} from "@/components/portfolio/portfolio-buttons"
import { TemplateReuseBox } from "@/components/portfolio/template-reuse"
import { Line } from "@/components/table-line"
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

// One part of what the page shows: its name, its button, then what it holds.
function Part({
  title,
  edit,
  children,
}: {
  title: string
  edit: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 p-4 not-last:border-b not-last:border-foreground/20">
      <div className="flex min-h-12 items-center justify-between gap-4">
        <h3 className="text-sm font-medium">{title}</h3>
        {edit}
      </div>
      {children}
    </div>
  )
}

function NamesBox({
  projectId,
  people,
  mayChangeName,
}: Pick<PortfolioView, "people"> & {
  projectId: string
  mayChangeName: boolean
}) {
  return (
    <TableBox title="Names on the page">
      <DataTable
        label="Names on the page"
        columns={[
          "Name",
          "Role",
          "On the page",
          ...(mayChangeName ? ["Change"] : []),
        ]}
        widths={widthsOf([
          "text",
          "long",
          "standard",
          ...(mayChangeName ? (["standard"] as const) : []),
        ])}
      >
        {people.map((person) => (
          <DataRow key={person.id}>
            <DataCell label="Name">
              <Line typed>{person.name}</Line>
            </DataCell>
            <DataCell label="Role">
              <Line>{rolesOf(person)}</Line>
            </DataCell>
            <DataCell label="On the page">
              <span className="whitespace-nowrap">
                {person.hasAgreed ? "Name shown" : "Name not shown"}
              </span>
            </DataCell>
            {mayChangeName && (
              <DataCell
                label="Change"
                className={person.isMe ? undefined : "@max-xl:hidden"}
              >
                {person.isMe && (
                  <OwnName
                    projectId={projectId}
                    isShown={person.hasAgreed}
                    shownAs={`${person.name}, ${rolesOf(person)}`}
                  />
                )}
              </DataCell>
            )}
          </DataRow>
        ))}
      </DataTable>
    </TableBox>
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
        <div className="@container relative flex flex-col gap-6">
          {sharedAt && (
            <TableBox title="Link">
              <div className="flex items-center justify-between gap-4 p-4">
                <Line typed>{address}</Line>
                <CopyButton text={address} label="the link" />
              </div>
            </TableBox>
          )}
          <NamesBox
            projectId={projectId}
            people={people}
            mayChangeName={isOnPage || mayHideName}
          />
          <TemplateReuseBox projectId={projectId} reuse={reuse} />
          <TableBox title="What the page shows">
            <Part
              title="About the project"
              edit={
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
                <Line typed>{about}</Line>
              ) : (
                <EmptyState size="inline" title="No text yet" />
              )}
            </Part>
            <Part
              title="Pictures"
              edit={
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
                <ol className="grid gap-4 @2xl:grid-cols-2">
                  {pictures.map(({ id, caption, source }) => (
                    <li key={id} className="flex min-w-0 flex-col gap-2">
                      <PictureView
                        src={publicPicturePath(code, id)}
                        label={caption}
                      />
                      <Line typed>{caption}</Line>
                      <Line quiet typed>
                        {source}
                      </Line>
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState
                  size="inline"
                  title={
                    isLeader && offered.length === 0
                      ? "The approved work has no drawings"
                      : "No pictures yet"
                  }
                />
              )}
            </Part>
          </TableBox>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
