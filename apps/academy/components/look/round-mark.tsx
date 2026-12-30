// IMHOGEN's logo without its word: the orange circle with three white sails, drawn after
// the left part of public/logo.png, on that picture's own pixels. Its two colours are the
// logo's and stay the same in the light and the dark look. It has one size everywhere
// (--look-round-mark). It says nothing by itself: the link around it, .look-round-link, has
// the name.
export function RoundMark() {
  return (
    <svg viewBox="0 0 2395 2395" aria-hidden className="look-round-mark">
      <circle cx="1197.5" cy="1197.5" r="1197.5" fill="var(--look-logo)" />
      <path
        fill="white"
        d="M1197 180 1370.5 481 1497.5 2081H896.5L1023.5 481ZM967.5 580 848 2081 282 1772ZM1426.5 580 1546 2081 2112 1772Z"
      />
      {/* At this size the two gaps between the sails are less than half a pixel wide and
          would be lost. A line in each is one pixel wide at every size, so it opens them
          here and lies inside them in the logo's own size. */}
      <path
        fill="none"
        stroke="var(--look-logo)"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
        d="M995.5 481 872.5 2081M1398.5 481 1521.5 2081"
      />
    </svg>
  )
}
