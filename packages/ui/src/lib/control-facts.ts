import type { DocumentControl } from "@imhogen/engine/document-control"
import type { Fact } from "@imhogen/ui/components/record-top-bar"

const when = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
})

// Short, so the document control fits one row. Every time is UTC, which is
// also Ghana's local time, the zone the people using the apps work in.
function time(value: Date | null) {
  return value ? when.format(value) : "-"
}

function duration(seconds: number | null) {
  if (seconds === null) {
    return undefined
  }

  const minutes = Math.round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60

  if (hours === 0) {
    return `${minutes} min`
  }

  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

// A person in the document control: the name, with the role as a badge.
function person(who: DocumentControl["preparedBy"]) {
  if (!who) {
    return { value: "Not assigned" }
  }

  return { value: who.name, badge: who.role ?? undefined }
}

// The document control as the top bar of a tool shows it (RecordTopBar). A tool
// nobody started has a dash for each.
export function controlFacts(control: DocumentControl | null): Fact[] {
  if (!control) {
    return [
      "Prepared by",
      "Checked by",
      "Date checked",
      "Date approved",
      "Started",
      "Completed",
    ].map((label) => ({ label, value: "-" }))
  }

  return [
    { label: "Prepared by", ...person(control.preparedBy) },
    { label: "Checked by", ...person(control.checkedBy) },
    { label: "Date checked", value: time(control.checkedAt) },
    { label: "Date approved", value: time(control.approvedAt) },
    { label: "Started", value: time(control.startedAt) },
    {
      label: "Completed",
      value: time(control.completedAt),
      badge: duration(control.durationSeconds),
    },
  ]
}
