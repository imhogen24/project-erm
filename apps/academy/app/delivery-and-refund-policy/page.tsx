import { TextPage } from "@/components/website/text-page"
import { metadataOf } from "@/lib/texts/metadata"
import { refundsPage } from "@/lib/texts/refunds"

const content = refundsPage()

export const metadata = metadataOf(content)

export default function Page() {
  return <TextPage content={content} />
}
