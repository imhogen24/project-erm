import { Line } from "@/components/table-line"
import { fromTheDifference } from "@/lib/changed-part"

const shown = (value: string) => (value === "" ? "Not given" : value)

// What a changed field says now, with what it said before under it, as the ERM shows
// a client's changed answer. Whoever draws it gives it its tint.
export function ChangedValues({
  values,
}: {
  values: { was: string; now: string }
}) {
  const { was, now } = fromTheDifference(values)

  return (
    <>
      <Line typed className="line-clamp-3">
        {shown(now)}
      </Line>
      <Line typed quiet className="line-clamp-3">
        Was: {shown(was)}
      </Line>
    </>
  )
}
