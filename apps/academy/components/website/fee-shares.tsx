"use client"

import { useState } from "react"

import { SegmentedChoice } from "@imhogen/ui/components/segmented-choice"
import { Notice } from "@/components/website/notice"
import type { ClosingFeeRow } from "@/lib/website"

// The closing fees, and what each student pays of them in a team of four, three or two. The
// first is a notice with a strip for each. Without JavaScript it stands on four.
export function FeeShares({ rows }: { rows: readonly ClosingFeeRow[] }) {
  const [students, setStudents] = useState("4")

  return (
    <ul
      aria-label="The closing fees"
      className="grid gap-px lg:grid-cols-[3fr_2fr]"
    >
      {rows.map(({ isFor, fee, splits }, index) => {
        const split =
          splits.find((each) => `${each.students}` === students) ?? splits[0]!

        return index === 0 ? (
          <li
            key={isFor}
            className="look-cell items-center overflow-hidden lg:row-span-2"
          >
            <div className="notice-choice flex w-full items-center justify-between gap-4 p-(--look-pad)">
              <span aria-hidden className="look-body">
                Students in your team
              </span>
              <SegmentedChoice
                label="Students in your team"
                value={students}
                choices={splits.map((each) => ({ value: `${each.students}` }))}
                onChange={(value) => {
                  // One is always chosen: pressing it again gives an empty value.
                  if (value !== "") {
                    setStudents(value)
                  }
                }}
              />
            </div>
            <div className="flex w-full justify-center px-(--look-pad) pt-4 pb-14 lg:pt-8 lg:pb-20">
              <Notice
                isFor={isFor}
                fee={fee}
                text={split.text}
                shares={split.shares}
              />
            </div>
          </li>
        ) : (
          <li
            key={isFor}
            className="look-cell justify-between gap-12 p-(--look-pad)"
          >
            <p className="look-body look-name max-w-72">{isFor}</p>
            <div>
              <p className="look-statement tabular-nums">{fee}</p>
              <p className="look-body mt-1 tabular-nums">{split.text}</p>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
