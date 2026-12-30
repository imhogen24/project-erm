// A fee as a notice on a campus board: what it is for, the amount in large figures and,
// along its foot, one strip to tear off for each student with what that student pays.
export function Notice({
  isFor,
  fee,
  text,
  shares,
}: {
  isFor: string
  fee: string
  // The same in words, "4 students, GHS 50 each".
  text: string
  shares: readonly string[]
}) {
  return (
    <div className="notice look-light bg-transparent!">
      <div className="notice-sheet">
        <p className="look-body look-name">{isFor}</p>
        <p className="notice-fee tabular-nums">{fee}</p>
        <p className="look-body tabular-nums">{text}</p>
      </div>
      <div aria-hidden className="notice-strips">
        {shares.map((share, index) => (
          <span
            key={`${shares.length}-${index}`}
            className="notice-strip tabular-nums"
          >
            {share}
          </span>
        ))}
      </div>
    </div>
  )
}
