import { PageRating } from "@/components/website/page-rating"
import { TextPage } from "@/components/website/text-page"
import { hasPublicQuotes } from "@/lib/public-quotes"
import { metadataOf } from "@/lib/texts/metadata"
import { questionsPage } from "@/lib/texts/questions"
import { QUESTIONS_PATH } from "@/lib/website-theme"

const content = questionsPage()

// Drawn at each visit, as a build cannot know whether there is a quote to link to.
export const dynamic = "force-dynamic"

export const metadata = metadataOf(content)

export default async function Page() {
  return (
    <TextPage
      content={content}
      hasQuotes={await hasPublicQuotes()}
      beforeContact={<PageRating page={QUESTIONS_PATH} />}
    />
  )
}
