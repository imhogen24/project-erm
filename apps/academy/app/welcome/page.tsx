import { redirect } from "next/navigation"

import { FormShortcuts } from "@imhogen/ui/components/form-shortcuts"
import { SignOutButton } from "@imhogen/ui/components/sign-out-button"
import { LookEntrance } from "@/components/look/entrance"
import { WelcomeForm } from "@/components/welcome-form"
import { personaFrom } from "@/lib/account-details"
import { requireSession } from "@/lib/session"
import { isSetUp } from "@/server/accounts/is-set-up"
import { setUpOf } from "@/server/accounts/set-up-of"
import { getDatabase } from "@/server/database"
import { soldPlans } from "@/server/plans/may-buy"
import { countInvitations } from "@/server/projects/my-invitations"

// Asked once, after the email is confirmed. Until it is sent, the proxy leads
// every other page here (server/auth/protect.ts).
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ as?: string | string[] }>
}) {
  const session = await requireSession()

  const database = getDatabase()

  if (await isSetUp({ ctx: { database, actor: session.user.id } })) {
    redirect("/")
  }

  const setUp = await setUpOf(database, session.user.id)
  const invitations = await countInvitations(database, session.user.id)
  const as = personaFrom((await searchParams).as)

  return (
    <LookEntrance
      title="Set up your account"
      stage="hopper"
      leadsHome={false}
      footer={<SignOutButton />}
    >
      <FormShortcuts />
      <WelcomeForm
        startsAs={
          setUp.isDepartmentContact || setUp.isInvited ? "lecturer" : as
        }
        setUp={setUp}
        // Somebody who was invited came for another team, also as a student.
        sold={invitations > 0 ? [] : soldPlans()}
      />
    </LookEntrance>
  )
}
