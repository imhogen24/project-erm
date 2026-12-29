import type { ReactNode } from "react"

// The rows of a table as the app shows them on a phone: a card for each, every answer
// under its label.
export function PictureCards({
  title,
  rows,
}: {
  title: string
  rows: {
    key: string
    answers: readonly (readonly [label: string, value: ReactNode])[]
  }[]
}) {
  return (
    <div className="border border-(--look-piece-line) text-sm">
      <p className="border-b border-(--look-piece-line) px-4 py-2.5 text-foreground">
        {title}
      </p>
      {rows.map(({ key, answers }) => (
        <div
          key={key}
          className="flex flex-col gap-3 p-4 not-last:border-b not-last:border-(--look-piece-line)"
        >
          {answers.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">{label}</span>
              <span className="text-[0.9375rem] text-foreground">{value}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
