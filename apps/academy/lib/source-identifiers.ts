// The identifiers a source is known by: a DOI or the number of a patent. Nothing else
// counts, so "CXS 176-1989" and "ASABE S352.2" are none. Pure.

const DOI = /(?<![\d.])10\.\d{4,9}\/\S+/g

// What follows the digits says which version of the patent it is, and does not count.
const PATENT =
  /(?<![\p{L}\p{N}])([A-Z]{2}\d{6,13})(?:[A-Za-z]\d?)?(?![\p{L}\p{N}])/gu

const OPENED_BY = new Map([
  [")", "("],
  ["]", "["],
  ["}", "{"],
])

const countOf = (text: string, sign: string) => text.split(sign).length - 1

// A sentence goes on after a DOI, so signs at its end are not part of it. A bracket that
// was opened inside it is.
function withoutEndSigns(doi: string): string {
  const last = doi.slice(-1)
  const opener = OPENED_BY.get(last)

  const isEndSign = opener
    ? countOf(doi, last) > countOf(doi, opener)
    : [".", ",", ";"].includes(last)

  return isEndSign ? withoutEndSigns(doi.slice(0, -1)) : doi
}

export function identifiersIn(text: string): string[] {
  const dois = (text.match(DOI) ?? [])
    .map((found) => withoutEndSigns(found).toLowerCase())
    .filter((doi) => !doi.endsWith("/"))

  const patents = [...text.replace(DOI, " ").matchAll(PATENT)].flatMap(
    ([, number]) => (number ? [number] : [])
  )

  return [...new Set([...dois, ...patents])]
}

export type SharedIdentifier = { identifier: string; ids: string[] }

// Each identifier that two rows or more have, with the IDs of those rows.
export function sharedIdentifiers(
  sources: readonly { id: string; texts: readonly string[] }[]
): SharedIdentifier[] {
  const idsBy = new Map<string, string[]>()

  for (const { id, texts } of sources) {
    for (const identifier of new Set(texts.flatMap(identifiersIn))) {
      idsBy.set(identifier, [...(idsBy.get(identifier) ?? []), id])
    }
  }

  return [...idsBy].flatMap(([identifier, ids]) =>
    ids.length > 1 ? [{ identifier, ids }] : []
  )
}
