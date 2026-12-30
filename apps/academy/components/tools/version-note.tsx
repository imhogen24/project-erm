import { LineLink } from "@/components/table-line"
import { earlierVersionName } from "@/lib/phase-state"

type Props =
  | {
      number: number
      approvedAt: Date
      isThesisOnly: boolean
      // The page of the version.
      backTo: string
      text?: undefined
      backLabel?: undefined
    }
  | {
      text: string
      backTo: string
      backLabel: string
      number?: undefined
      approvedAt?: undefined
      isThesisOnly?: undefined
    }

// Says above a kept or client-approved screen which version of it this is, with
// the way back.
export function VersionNote(props: Props) {
  const line =
    props.text ??
    earlierVersionName({
      number: props.number,
      approvedAt: props.approvedAt,
      isThesisOnly: props.isThesisOnly,
    })

  const linkLabel = props.backLabel ?? `Back to version ${props.number}`

  return (
    <div
      role="status"
      data-tone="quiet"
      className="note-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm"
    >
      <p className="font-medium">{line}</p>
      <LineLink href={props.backTo}>{linkLabel}</LineLink>
    </div>
  )
}
