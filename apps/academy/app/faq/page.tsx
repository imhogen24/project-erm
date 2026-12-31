import { TextPage } from "@/components/website/text-page"
import { metadataOf } from "@/lib/texts/metadata"
import { questionsPage } from "@/lib/texts/questions"

const content = questionsPage()

export const metadata = metadataOf(content)

export default function Page() {
  return <TextPage content={content} />
}
