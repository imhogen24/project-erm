import type { Metadata, Viewport } from "next"
import { Geist, Geist_Mono } from "next/font/google"

import "./globals.css"
import { HydrationMark } from "@imhogen/ui/components/hydration-mark"
import { WholePage } from "@imhogen/ui/components/whole-page"
import { cn } from "@imhogen/ui/lib/utils"
import { AcademyTheme, FirstLook } from "@/components/academy-theme"
import { authPage } from "@/lib/auth-page"

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" })

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

// What the browser tab says of a page that has no title of its own.
export const metadata: Metadata = { title: authPage.name }

// The keyboard of a phone makes the page shorter, so it never covers the field in use.
export const viewport: Viewport = { interactiveWidget: "resizes-content" }

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "antialiased",
        fontMono.variable,
        "font-sans",
        geist.variable
      )}
    >
      <head>
        <FirstLook />
      </head>
      <body>
        <WholePage>
          <AcademyTheme>{children}</AcademyTheme>
          <HydrationMark />
        </WholePage>
      </body>
    </html>
  )
}
