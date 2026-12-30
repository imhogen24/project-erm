import { cn } from "@imhogen/ui/lib/utils"

// The renders of the machine (scripts/machine/), each in the widths it is shown in. How
// high one is follows from its width.
const pictures = {
  opening: { widths: [760, 1100, 1600], height: 0.96 },
  phase: { widths: [720, 1040, 1520], height: 1 },
} as const

export type PictureName = "opening" | `p${number}`

const addressOf = (name: PictureName, width: number) =>
  `/machine/${name}-${width}.avif`

// A file of public/, as it is: Next's image service costs money for each picture, and
// these are made small already.
export function MachinePicture({
  name,
  shows = "",
  sizes,
  isFirst = false,
  onLoad,
  className,
}: {
  name: PictureName
  // One sentence for a screen reader. Left out where a scene around it says it.
  shows?: string
  sizes: string
  // The one that is seen first, and so is asked for first. All others wait until somebody
  // comes near.
  isFirst?: boolean
  onLoad?: () => void
  className?: string
}) {
  const { widths, height } = pictures[name === "opening" ? "opening" : "phase"]
  const [small, , large] = widths

  return (
    // eslint-disable-next-line @next/next/no-img-element -- a small file of our own, in the widths it is shown in; next/image would cost money per picture
    <img
      src={addressOf(name, small)}
      srcSet={widths
        .map((width) => `${addressOf(name, width)} ${width}w`)
        .join(", ")}
      sizes={sizes}
      width={large}
      height={Math.round(large * height)}
      alt={shows}
      loading={isFirst ? "eager" : "lazy"}
      fetchPriority={isFirst ? "high" : undefined}
      decoding="async"
      draggable={false}
      onLoad={onLoad}
      className={cn("machine-picture", className)}
    />
  )
}
