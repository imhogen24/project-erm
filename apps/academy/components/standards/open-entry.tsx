"use client"

import { useOpenStandard } from "@/components/standards/standards-provider"

// The name of an entry on the page Standards library. It opens the panel on it.
export function OpenEntry({
  entryId,
  name,
}: {
  entryId: string
  name: string
}) {
  const openStandard = useOpenStandard()

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(event) => openStandard(entryId, event.currentTarget)}
      className="stretched-link w-fit text-left [overflow-wrap:anywhere]"
    >
      {name}
    </button>
  )
}
