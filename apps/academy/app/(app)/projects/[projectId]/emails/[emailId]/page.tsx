import { AppFrame } from "@/components/app-frame"
import { EmailDraft } from "@/components/emails/email-draft"
import { DraftView, FrozenView } from "@/components/emails/email-view"
import { emailsPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
// The tools, which screen PDFs need registered when an email is sent.
import "@/lib/tools"
import { readEmail } from "@/server/project-emails/read-emails"

// Making the attached PDFs when an email is sent can take a while.
export const maxDuration = 300

// One official email: a draft that a student types in, or what was sent, as text.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string; emailId: string }>
}) {
  const { projectId, emailId } = await params
  const opened = await enterProject(projectId)

  const email = await orNotFound(
    readEmail({ ctx: await myContext(), input: { projectId, emailId } })
  )

  return (
    <AppFrame project={opened} current={emailsPath(projectId)}>
      {email.kind === "frozen" ? (
        <FrozenView projectId={projectId} email={email} />
      ) : email.may.write ? (
        <EmailDraft projectId={projectId} email={email} />
      ) : (
        <DraftView projectId={projectId} email={email} />
      )}
    </AppFrame>
  )
}
