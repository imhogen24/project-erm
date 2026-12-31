import { TextPage } from "@/components/website/text-page"
import { hasPublicQuotes } from "@/lib/public-quotes"
import { metadataOf } from "@/lib/texts/metadata"
import { refundsPage } from "@/lib/texts/refunds"

const content = refundsPage()

// Drawn at each visit, as a build cannot know whether there is a quote to link to.
export const dynamic = "force-dynamic"

export const metadata = metadataOf(content)

export default async function Page() {
  return <TextPage content={content} hasQuotes={await hasPublicQuotes()} />
}
