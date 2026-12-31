import { Button } from "@imhogen/ui/components/ui/button"
import { LookLink } from "@/components/look/look-link"
import { TextPage } from "@/components/website/text-page"
import { hasPublicQuotes } from "@/lib/public-quotes"
import { aboutPage } from "@/lib/texts/about"
import { metadataOf } from "@/lib/texts/metadata"
import { START_HREF } from "@/lib/website"

const content = aboutPage()

// Drawn at each visit, as a build cannot know whether there is a quote to link to.
export const dynamic = "force-dynamic"

export const metadata = metadataOf(content)

export default async function Page() {
  return (
    <TextPage content={content} hasQuotes={await hasPublicQuotes()}>
      <section
        aria-labelledby="start-heading"
        className="look-width flex flex-col items-center pt-8 pb-32 text-center md:pb-56"
      >
        <h2 id="start-heading" className="look-closing">
          Start with a brief.
        </h2>
        <div data-size="large" className="look-line mt-10">
          <Button asChild>
            <LookLink href={START_HREF}>Start Project</LookLink>
          </Button>
        </div>
      </section>
    </TextPage>
  )
}
