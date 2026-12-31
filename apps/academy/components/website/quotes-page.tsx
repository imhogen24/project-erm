import { useId } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { cn } from "@imhogen/ui/lib/utils"
import { LookLink } from "@/components/look/look-link"
import { LookHeading } from "@/components/look/section"
import { WebsitePage } from "@/components/website/website-page"
import { GIVE_FEEDBACK_PATH } from "@/lib/app-feedback"
import { quoteSize, type PublicQuote } from "@/lib/public-quote"
import { START_HREF } from "@/lib/website"

// One person's words, then who says them: a quotation with its source.
function Quote({
  quote: { quote, role, institution, part, portfolioHref },
  className,
}: {
  quote: PublicQuote
  className?: string
}) {
  const source = useId()

  return (
    <figure className={cn("quote", className)}>
      <blockquote data-size={quoteSize(quote)} className="quote-words">
        <p>“{quote}”</p>
      </blockquote>
      <figcaption className="quote-source">
        <div id={source}>
          <p className="look-name">{role}</p>
          {institution && <p>{institution}</p>}
          {part && <p>{part}</p>}
        </div>
        {portfolioHref && (
          <LookLink
            href={portfolioHref}
            aria-describedby={source}
            className="quote-link look-focus"
          >
            View project
          </LookLink>
        )}
      </figcaption>
    </figure>
  )
}

// The public page /feedback: the words of people who use Academy are its picture. The newest
// stand on one sheet of white paper, the others in quiet rows under it. It takes the quotes,
// and is there only while there is one.
export function QuotesPage({ quotes }: { quotes: readonly PublicQuote[] }) {
  return (
    <WebsitePage hasQuotes>
      <div className="quotes-ground">
        <div className="look-width quotes">
          <header className="look-text quotes-head">
            <LookHeading as="h1" second="From people who use Academy.">
              In their own words.
            </LookHeading>
            <LookLink
              href={GIVE_FEEDBACK_PATH}
              className="quotes-give look-small look-link look-focus"
            >
              Give feedback
            </LookLink>
          </header>
          <ul aria-label="Quotes, the newest first">
            {quotes.map((quote, index) => (
              // Nothing about a quote says which feedback it is from.
              <li
                key={index}
                className={index === 0 ? "quote-sheet" : "quote-row"}
              >
                <Quote
                  quote={quote}
                  className={index === 0 ? "look-light" : undefined}
                />
              </li>
            ))}
          </ul>
        </div>
      </div>
      <section
        aria-labelledby="start-heading"
        className="look-width flex flex-col items-center pt-16 pb-32 text-center md:pt-24 md:pb-56"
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
    </WebsitePage>
  )
}
