import type { Metadata } from "next"

import { authPage } from "@/lib/auth-page"

import type { TextPageContent } from "./text-page"

// What the browser's tab, a search engine and a shared link say of a page of text.
export const metadataOf = ({
  headTitle: title,
  description,
}: TextPageContent): Metadata => ({
  title,
  description,
  openGraph: { type: "website", siteName: authPage.name, title, description },
  twitter: { card: "summary", title, description },
})
