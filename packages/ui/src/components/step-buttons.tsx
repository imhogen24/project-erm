"use client"

import { ArrowArcLeftIcon, ArrowArcRightIcon } from "@phosphor-icons/react"

import { Button } from "@imhogen/ui/components/ui/button"
import { useStepsOf } from "@imhogen/ui/lib/open-forms"
import { useOnApple } from "@imhogen/ui/lib/use-on-apple"

// Undo and Redo of a form with steps (`undo` on RecordApp), wherever they stand on the
// page. `form` is the form's `idPrefix`.
export function StepButtons({ form = "" }: { form?: string }) {
  const { canUndo, canRedo, undo, redo } = useStepsOf(form)
  const onApple = useOnApple()

  return (
    <div role="group" aria-label="Undo and redo" className="flex gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Undo"
        title={onApple ? "Undo (⌘Z)" : "Undo (Ctrl+Z)"}
        disabled={!canUndo}
        onClick={undo}
      >
        <ArrowArcLeftIcon aria-hidden />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Redo"
        title={onApple ? "Redo (⇧⌘Z)" : "Redo (Ctrl+Y)"}
        disabled={!canRedo}
        onClick={redo}
      >
        <ArrowArcRightIcon aria-hidden />
      </Button>
    </div>
  )
}
