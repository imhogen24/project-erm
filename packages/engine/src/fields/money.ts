// An amount as people read it, to two decimal places, with its currency code
// before it when it has one, such as "GHS 37,760.00".
const twoPlaces = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function moneyText(value: number, currency?: string): string {
  const text = twoPlaces.format(value)

  return currency ? `${currency} ${text}` : text
}
