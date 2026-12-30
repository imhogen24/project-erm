"use client"

import { useId } from "react"

import { Switch } from "@imhogen/ui/components/ui/switch"

// Something that is on or off at once, without a button to save it. A yes or no that is an
// answer is a choice (SegmentedChoice), and one of several things that are picked is a tick.
export function LookSwitch({
  label,
  isOn,
  isOff = false,
  onChange,
}: {
  label: string
  isOn: boolean
  // It cannot be used now.
  isOff?: boolean
  onChange: (isOn: boolean) => void
}) {
  const id = useId()

  return (
    <span className="look-switch-line">
      <label htmlFor={id}>{label}</label>
      <Switch
        id={id}
        checked={isOn}
        disabled={isOff}
        onCheckedChange={onChange}
      />
    </span>
  )
}
