"use client"

import { useEffect, useState } from "react"

// What a name of the scale comes to in this window, read from the styles themselves.
export function Measured({ name }: { name: string }) {
  const [value, setValue] = useState<string>()

  useEffect(() => {
    const read = () => {
      const probe = document.createElement("div")

      probe.style.cssText = `position:absolute;visibility:hidden;width:var(${name})`
      document.body.append(probe)
      setValue(`${Math.round(probe.getBoundingClientRect().width)}`)
      probe.remove()
    }

    read()
    window.addEventListener("resize", read)

    return () => window.removeEventListener("resize", read)
  }, [name])

  return <span className="look-number">{value}</span>
}
