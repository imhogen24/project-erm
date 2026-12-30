import type { ReactNode } from "react"
import Image from "next/image"

import {
  SignInArt,
  type SignInArtProps,
} from "@imhogen/ui/components/sign-in-art"

// What the frame takes from its app: its name, under the form, the logo's alt
// text, and what it says beside the drawing.
export type AuthFrameApp = {
  name: string
  logoAlt: string
  art: SignInArtProps
}

// The frame of every page before a session: the drawing on the left, the
// logo, the heading and its form on the right. A form taller than the screen
// scrolls with the page, and the drawing stays in view.
export function AuthFrame({
  app,
  title,
  children,
  footer,
}: {
  app: AuthFrameApp
  title: string
  children: ReactNode
  // Under the form, such as the link to the other of sign-in and sign-up.
  footer?: ReactNode
}) {
  return (
    <div className="grid min-h-svh w-full grid-cols-1 md:grid-cols-[minmax(0,1fr)_28rem] lg:grid-cols-[minmax(0,1fr)_34rem]">
      <SignInArt {...app.art} />
      <main
        data-slot="auth-main"
        className="flex min-h-svh flex-col bg-background px-6 py-8 sm:px-10 lg:px-14 lg:py-12"
      >
        <Image
          src="/logo.png"
          alt={app.logoAlt}
          width={160}
          height={39}
          priority
          className="h-auto w-36 lg:w-40"
        />
        <div className="my-auto flex w-full max-w-sm flex-col gap-10 py-10">
          <h1 className="text-4xl font-semibold tracking-tight">{title}</h1>
          {children}
          {footer && (
            <div className="text-sm text-muted-foreground">{footer}</div>
          )}
        </div>
        <p className="text-sm text-muted-foreground">{app.name}</p>
      </main>
    </div>
  )
}
