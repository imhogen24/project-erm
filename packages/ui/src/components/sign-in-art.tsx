import { NoiseTexture } from "@imhogen/ui/components/ui/noise-texture"
import { cn } from "@imhogen/ui/lib/utils"

// The facets of the logo's mark, drawn as a technical drawing: outlines only,
// with a ground line and a centre line. The strokes draw in once on load.
const outlines = [
  "M206 97 L180 420 L302 420 L277 97 Z",
  "M195 117 L57 357 L172 420 Z",
  "M287 117 L427 357 L312 420 Z",
  "M206 97 L241 36 L277 97",
]

// What an app says beside the drawing.
export type SignInArtProps = {
  heading: string
  // Smaller, under the heading. Left out, only the heading shows.
  line?: string
}

// The drawing alone, for a page that puts its own words with it.
export function SignInDrawing({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 484 484"
      aria-hidden
      className={cn("text-primary", className)}
      fill="none"
      stroke="currentColor"
      strokeLinejoin="round"
    >
      <line
        x1="0"
        y1="420"
        x2="484"
        y2="420"
        strokeWidth="1"
        opacity="0.35"
        vectorEffect="non-scaling-stroke"
      />
      <line
        x1="241"
        y1="0"
        x2="241"
        y2="484"
        strokeWidth="1"
        strokeDasharray="4 6"
        opacity="0.35"
        vectorEffect="non-scaling-stroke"
      />
      {outlines.map((path) => (
        <path
          key={path}
          d={path}
          pathLength={1}
          strokeWidth="1.4"
          className="[stroke-dasharray:1] motion-safe:animate-[draw-in_1.6s_ease-out_both]"
        />
      ))}
    </svg>
  )
}

export function SignInArt({ heading, line }: SignInArtProps) {
  return (
    <div
      data-slot="sign-in-art"
      className="sticky top-0 hidden h-svh overflow-hidden border-r bg-muted/40 md:block"
    >
      <NoiseTexture data-slot="grain" />
      <SignInDrawing className="absolute -top-8 -right-16 h-[70%] w-auto" />
      <div className="relative z-10 flex h-full flex-col justify-end p-12 lg:p-16">
        <h2 className="max-w-lg text-4xl leading-[1.1] font-medium tracking-tight text-balance lg:text-5xl">
          {heading}
        </h2>
        {line && (
          <p className="mt-5 max-w-md text-base text-muted-foreground">
            {line}
          </p>
        )}
      </div>
    </div>
  )
}
