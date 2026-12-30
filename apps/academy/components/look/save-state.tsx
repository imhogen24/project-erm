"use client"

import { savingWords, useSaving } from "@/lib/saving"

// How saving goes on the open screen, in the bar at the top. Its place is always as wide, so
// nothing beside it moves when the words change, and it is there from the start, so a screen
// reader hears every change. Why something was refused hangs under it, over the page, until
// it is put right.
export function LookSaveState() {
  const state = useSaving()
  // Only ever asked for in the browser: on the server there is no state.
  const said = state && savingWords(state, new Date())

  return (
    <div
      role="status"
      aria-label="Saving"
      data-wrong={said?.isWrong || undefined}
      className="look-save"
    >
      {said && (
        <>
          <span>{said.words}</span>
          {said.reason && (
            <span className="look-save-reason">{said.reason}</span>
          )}
        </>
      )}
    </div>
  )
}
