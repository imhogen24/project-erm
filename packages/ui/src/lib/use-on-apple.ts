import { useSyncExternalStore } from "react"

const noChange = () => () => undefined

const isApple = () => /Mac|iPhone|iPad|iPod/.test(navigator.userAgent)

// Whether shortcuts are named as on an Apple computer. Not known on the server.
export const useOnApple = () =>
  useSyncExternalStore(noChange, isApple, () => false)
