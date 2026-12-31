import { TextPage } from "@/components/website/text-page"
import { metadataOf } from "@/lib/texts/metadata"
import { termsPage } from "@/lib/texts/terms"

const content = termsPage()

export const metadata = metadataOf(content)

export default function Page() {
  return <TextPage content={content} />
}
