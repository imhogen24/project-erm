// A few figures side by side in one quiet strip, each number over what it counts.
export function LookTotals({
  title,
  items,
}: {
  title: string
  items: readonly (readonly [label: string, value: string])[]
}) {
  return (
    <section aria-label={title} className="look-totals">
      <h2 className="sr-only">{title}</h2>
      <dl className="look-totals-list">
        {items.map(([label, value]) => (
          <div key={label} className="look-totals-one">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
