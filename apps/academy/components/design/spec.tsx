import type { ReactNode } from "react"

import { designParts, type DesignPart } from "@/components/design/parts"
import { LookBlock } from "@/components/look/block"

// One part of the page, under the head every group in Academy has.
export function DesignSection({
  part,
  children,
}: {
  part: DesignPart
  children: ReactNode
}) {
  return (
    <LookBlock
      id={part}
      title={designParts.find(({ id }) => id === part)!.label}
      className="look-design-part"
    >
      <div className="look-specs">{children}</div>
    </LookBlock>
  )
}

// One thing of the family: its name and its job at the left, and the real part at the right.
export function Spec({
  name,
  job,
  children,
}: {
  name: string
  job?: string
  children: ReactNode
}) {
  return (
    <div className="look-spec">
      <div className="look-spec-words">
        <h3>{name}</h3>
        {job && <p>{job}</p>}
      </div>
      <div className="look-spec-shown">{children}</div>
    </div>
  )
}
