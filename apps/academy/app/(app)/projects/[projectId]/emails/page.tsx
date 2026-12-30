import { notFound } from "next/navigation"
import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { EmailsBox } from "@/components/emails/emails-box"
import { NewEmail } from "@/components/emails/new-email"
import { LookRead } from "@/components/look/read"
import { LookRowsWaiting } from "@/components/look/waiting"
import { emailsPath, projectPath } from "@/lib/project-paths"
import { enterProject, myContext } from "@/lib/projects"
import {
  hasEmailsPage,
  mayOnEmails,
  readsDrafts,
} from "@/server/project-emails/access"
import { listEmails } from "@/server/project-emails/read-emails"

async function Emails({ projectId }: { projectId: string }) {
  const { drafts, sent } = await listEmails({
    ctx: await myContext(),
    input: { projectId },
  })

  return (
    <div className="look-parts">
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
    </div>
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
        <LookRead
          waiting={
            <LookRowsWaiting title={hasDrafts ? "Drafts" : "Sent"} hasUnder />
          }
        >
          <Emails projectId={projectId} />
        </LookRead>
      </PageSheet>
    </AppFrame>
  )
}
