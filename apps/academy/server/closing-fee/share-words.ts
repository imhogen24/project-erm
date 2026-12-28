import { closingFeePath } from "@/lib/project-paths"
import {
  closingShareAsked,
  closingShareReminder,
} from "@/server/email/templates/closing-share"
import type { RenderedEmail } from "@/server/email/templates/html"

type Told = { name: string; share: string; link: string }

// What a student reads when they are asked for a share, and where it leads. A closing fee
// and a plan (server/plans/purchase-rows.ts) differ only in this.
export type ShareWords = {
  // Left out for a plan, which belongs to a workspace.
  projectId?: string
  path: string
  title: (share: string) => string
  asked: (told: Told) => RenderedEmail
  reminder: (told: Told) => RenderedEmail
}

export const closingFeeWords = ({
  id,
  name: project,
}: {
  id: string
  name: string
}): ShareWords => ({
  projectId: id,
  path: closingFeePath(id),
  title: (share) => `Your share of the closing fee of ${project} is ${share}`,
  asked: (told) => closingShareAsked({ ...told, project }),
  reminder: (told) => closingShareReminder({ ...told, project }),
})
