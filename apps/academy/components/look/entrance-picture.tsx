"use client"

import { useEffect, useState } from "react"

import {
  MachinePicture,
  type PictureName,
} from "@/components/website/machine/machine-picture"

// Half of a wide window, or as high as it is. On a phone the machine is drawn wider than
// 264px, up to the width of the window, and the smaller number is given on purpose: a sharp
// screen then takes the file of 760 or 1100px and stays under 80 KB. With its real width it
// would load the largest one.
const SIZES =
  "(min-width: 1024px) min(50vw, 96vh), (min-width: 768px) 440px, 264px"

// The picture of the page somebody comes from. Only the browser sets it, and a page that is
// loaded anew starts without one.
let last: PictureName | undefined

// The machine before the app opens. From one page to the next the old picture stays until the
// new one is there, and then gives way to it (app/look-entrance.css).
export function EntrancePicture({ name }: { name: PictureName }) {
  const [before] = useState(() => (last === name ? undefined : last))
  const [isLoaded, setIsLoaded] = useState(false)

  useEffect(() => {
    last = name
  }, [name])

  return (
    <div
      className="look-entrance-picture"
      data-change={before && (isLoaded ? "done" : "waiting")}
    >
      {before && (
        <div data-picture="before" data-of={before}>
          <MachinePicture name={before} sizes={SIZES} />
        </div>
      )}
      <div data-picture="now" data-of={name}>
        <MachinePicture
          name={name}
          sizes={SIZES}
          onLoad={() => setIsLoaded(true)}
        />
      </div>
    </div>
  )
}
