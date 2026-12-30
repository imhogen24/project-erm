import { notFound } from "next/navigation"
import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { EmailsBox } from "@/components/emails/emails-box"
import { NewEmail } from "@/components/emails/new-email"
import { LookGhostList, LookLoading } from "@/components/look/ghost"
import { LookPart } from "@/components/look/part"
import { emailsPath, projectPath } from "@/lib/project-paths"
import { enterProject, myContext } from "@/lib/projects"
import {
  hasEmailsPage,
  mayOnEmails,
  readsDrafts,
} from "@/server/project-emails/access"
import { listEmails } from "@/server/project-emails/read-emails"

async function readEmails(projectId: string) {
  const { drafts, sent } = await listEmails({
    ctx: await myContext(),
    input: { projectId },
  })

  return (
    <>
      {drafts && (
        <EmailsBox
          title="Drafts"
          empty="No drafts"
          projectId={projectId}
          emails={drafts}
          hasStatus
        />
      )}
      <EmailsBox
        title="Sent"
        empty="No sent emails"
        projectId={projectId}
        emails={sent}
      />
    </>
  )
}

// The official emails of a project: the drafts for the team and its supervisor, and what
// was sent for everyone on it.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)

  // Whether the page is there for this person comes first, so that "Page not found" is
  // sent as one.
  const ctx = await myContext()

  if (!(await hasEmailsPage(ctx, opened))) {
    notFound()
  }

  const [{ write }, hasDrafts] = await Promise.all([
    mayOnEmails(ctx, opened),
    readsDrafts(ctx, opened),
  ])

  return (
    <AppFrame project={opened} current={emailsPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Emails"
        actions={write && <NewEmail projectId={projectId} />}
      >
        <div className="look-page">
          <LookPart
            ghost={
              <LookLoading>
                <LookGhostList rows={4} />
                {hasDrafts && <LookGhostList rows={2} />}
              </LookLoading>
            }
            read={() => readEmails(projectId)}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
