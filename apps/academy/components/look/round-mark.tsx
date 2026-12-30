// IMHOGEN's logo without its word: the orange circle with three white sails, drawn after
// the left part of public/logo.png, on that picture's own pixels. Its two colours are the
// logo's and stay the same in the light and the dark look. It says nothing by itself: what
// it stands in, such as a link, has the name.
export function RoundMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 2395 2395" aria-hidden className={className}>
      <circle cx="1197.5" cy="1197.5" r="1197.5" fill="var(--look-logo)" />
      <path
        fill="white"
        d="M1197 180 1370.5 481 1497.5 2081H896.5L1023.5 481ZM967.5 580 848 2081 282 1772ZM1426.5 580 1546 2081 2112 1772Z"
      />
    </svg>
  )
}
