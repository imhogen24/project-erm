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
      className="w-fit text-left [overflow-wrap:anywhere] underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {name}
    </button>
  )
}
