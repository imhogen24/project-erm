import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { EmailsBox } from "@/components/emails/emails-box"
import { NewEmail } from "@/components/emails/new-email"
import { emailsPath, projectPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { listEmails } from "@/server/project-emails/read-emails"

// The official emails of a project: the drafts for the team and its supervisor, and what
// was sent for everyone on it.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)

  const { drafts, sent, mayWrite } = await orNotFound(
    listEmails({ ctx: await myContext(), input: { projectId } })
  )

  return (
    <AppFrame project={opened} current={emailsPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Emails"
        actions={mayWrite && <NewEmail projectId={projectId} />}
      >
        <div className="@container relative flex flex-col gap-6">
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
      </PageSheet>
    </AppFrame>
  )
}
