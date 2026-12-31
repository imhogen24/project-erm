import { cn } from "@imhogen/ui/lib/utils"
import { LookLink } from "@/components/look/look-link"

type Policy = { text: string; href: string }

// In a tab of its own, so nothing that was typed is lost.
const PolicyLink = ({ text, href }: Policy) => (
  <LookLink href={href} target="_blank" rel="noopener">
    {text}
    <span className="sr-only"> (opens in a new tab)</span>
  </LookLink>
)

// What somebody agrees to by pressing the button over it, with both names as links.
export const Agreement = ({
  before,
  first,
  between,
  second,
  className,
}: {
  before: string
  first: Policy
  between: string
  second: Policy
  className?: string
}) => (
  <p className={cn("look-agreement", className)}>
    {before}
    <PolicyLink {...first} />
    {between}
    <PolicyLink {...second} />.
  </p>
)
