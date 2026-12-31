import { Fragment, type ReactNode } from "react"

import { LookLink } from "@/components/look/look-link"
import { LookHeading } from "@/components/look/section"
import { OnThisPage } from "@/components/website/on-this-page"
import { WebsitePage } from "@/components/website/website-page"
import {
  longDay,
  numbersKept,
  type TextBlock,
  type TextPageContent,
  type TextPart,
  type TextTable,
  type Words,
} from "@/lib/texts/text-page"

const Said = ({ words }: { words: Words }) =>
  [words].flat().map((each, index) =>
    each instanceof Object ? (
      <LookLink
        key={index}
        href={each.href}
        className="text-page-link look-focus"
      >
        {numbersKept(each.text)}
      </LookLink>
    ) : (
      <Fragment key={index}>{numbersKept(each)}</Fragment>
    )
  )

// A real table. On a phone each row is a small block, with the name of the column before
// what it says. The roles are written out, as a browser drops them from a table that is
// drawn as blocks.
function Table({ label, columns, rows }: TextTable) {
  return (
    <table role="table" aria-label={label} className="text-page-table">
      <thead role="rowgroup">
        <tr role="row">
          {columns.map((column) => (
            <th key={column} role="columnheader" scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map(([name, ...cells]) => (
          <tr key={name} role="row">
            <th role="rowheader" scope="row">
              {numbersKept(name)}
            </th>
            {cells.map((cell, index) => (
              <td key={cell} role="cell">
                <span aria-hidden className="text-page-column">
                  {columns[index + 1]}
                </span>
                <span>{numbersKept(cell)}</span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Block({ block }: { block: TextBlock }) {
  if (!(block instanceof Object) || Array.isArray(block)) {
    return (
      <p>
        <Said words={block} />
      </p>
    )
  }

  if ("table" in block) {
    return <Table {...block.table} />
  }

  return (
    <dl className="text-page-facts">
      {block.facts.map(({ name, says }) => (
        <div key={name}>
          <dt>{numbersKept(name)}</dt>
          <dd>
            <Said words={says} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

const Blocks = ({ blocks }: { blocks: readonly TextBlock[] }) =>
  blocks.map((block, index) => <Block key={index} block={block} />)

// Its title is a link to itself, so its address can be copied and shared.
const Part = ({ part: { id, title, blocks } }: { part: TextPart }) => (
  <section id={id} aria-labelledby={`${id}-heading`} className="text-page-part">
    <h3 id={`${id}-heading`}>
      <LookLink href={`#${id}`} className="look-focus">
        {numbersKept(title)}
      </LookLink>
    </h3>
    <Blocks blocks={blocks} />
  </section>
)

// A page to read and to find a section in: the sections at the left, in view while the text
// goes by, and one column of text on the line of the footer's second column. On a phone the
// sections stand first. It works without JavaScript, and every section and every part of one
// has an address.
export function TextPage({
  content: { title, second, inEffectFrom, intro, isNumbered, sections },
  hasQuotes,
  beforeContact,
  children,
}: {
  content: TextPageContent
  hasQuotes: boolean
  // Between the text and the contact details, such as the question at the end of /faq.
  beforeContact?: ReactNode
  // After the text, such as the one button of About.
  children?: ReactNode
}) {
  // Contact is no part of the document, and has no number.
  const numbered = sections.map((section, index) => ({
    ...section,
    title:
      isNumbered && section.id !== "contact"
        ? `${index + 1}. ${section.title}`
        : section.title,
  }))

  return (
    <WebsitePage hasQuotes={hasQuotes}>
      <div className="look-width">
        <div className="look-text text-page">
          <header>
            <LookHeading as="h1" second={second}>
              {title}
            </LookHeading>
            {inEffectFrom && (
              <p className="text-page-day">
                In effect from{" "}
                <time dateTime={inEffectFrom}>{longDay(inEffectFrom)}</time>
              </p>
            )}
          </header>
          <nav aria-labelledby="on-this-page" className="text-page-nav">
            <p id="on-this-page" className="look-name">
              On this page
            </p>
            <OnThisPage
              sections={numbered.map(({ id, title: name }) => ({
                id,
                title: name,
              }))}
            />
          </nav>
          <div className="text-page-words">
            {intro.length > 0 && (
              <div className="text-page-intro">
                <Blocks blocks={intro} />
              </div>
            )}
            {numbered.map(({ id, title: name, blocks, parts = [] }) => (
              <Fragment key={id}>
                {id === "contact" && beforeContact}
                <section id={id} aria-labelledby={`${id}-heading`}>
                  <h2 id={`${id}-heading`}>{name}</h2>
                  <Blocks blocks={blocks} />
                  {parts.map((part) => (
                    <Part key={part.id} part={part} />
                  ))}
                </section>
              </Fragment>
            ))}
          </div>
        </div>
      </div>
      {children}
    </WebsitePage>
  )
}
