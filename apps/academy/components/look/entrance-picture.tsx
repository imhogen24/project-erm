"use client"

import { useEffect, useState } from "react"

import {
  MachinePicture,
  type PictureName,
} from "@/components/website/machine/machine-picture"

// Half of a wide window, or as high as it is. On a phone it is never larger than this, so
// the browser takes one of the two small files.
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
