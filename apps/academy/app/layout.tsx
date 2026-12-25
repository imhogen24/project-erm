import { Geist, Geist_Mono } from "next/font/google"

import "./globals.css"
import { HydrationMark } from "@imhogen/ui/components/hydration-mark"
import { ThemeProvider } from "@imhogen/ui/components/theme-provider"
import { cn } from "@imhogen/ui/lib/utils"

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" })

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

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
      <body>
        <ThemeProvider>{children}</ThemeProvider>
        <HydrationMark />
      </body>
    </html>
  )
}
