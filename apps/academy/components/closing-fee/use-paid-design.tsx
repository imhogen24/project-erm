"use client"

import { Button } from "@imhogen/ui/components/ui/button"
import { AskFirst } from "@/components/ask-first"
import { takePaidDesignAction } from "@/lib/closing-fee-actions"

import { FEE_STATE_ID } from "./fee-state-id"

// Settles the fee of a design project with what its research project paid. No button is
// left then, so the focus goes on to the state.
export function UsePaidDesign({ projectId }: { projectId: string }) {
  return (
    <AskFirst
      trigger={<Button>Use the paid design</Button>}
      title="Use it for this project?"
      consequence="Another design project started from the same research will pay its own fee."
      keep="Not now"
      button="Use the paid design"
      busyButton="Saving…"
      variant="default"
      run={() => takePaidDesignAction(projectId)}
      focusAfter={FEE_STATE_ID}
      readAgain
    />
  )
}
