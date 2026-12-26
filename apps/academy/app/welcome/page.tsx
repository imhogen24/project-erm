import { redirect } from "next/navigation"

import { AuthFrame } from "@imhogen/ui/components/auth-frame"
import { SignOutButton } from "@imhogen/ui/components/sign-out-button"
import { WelcomeForm } from "@/components/welcome-form"
import { personaFrom } from "@/lib/account-details"
import { authPage } from "@/lib/auth-page"
import { requireSession } from "@/lib/session"
import { isSetUp } from "@/server/accounts/is-set-up"
import { getDatabase } from "@/server/database"
import { contactSetUpOf } from "@/server/supervisors/groups-of"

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

  const contact = await contactSetUpOf(database, session.user.id)
  const as = personaFrom((await searchParams).as)

  return (
    <AuthFrame
      app={authPage}
      title="Set up your account"
      footer={<SignOutButton />}
    >
      <WelcomeForm
        startsAs={contact.isDepartmentContact ? "lecturer" : as}
        contact={contact}
      />
    </AuthFrame>
  )
}
