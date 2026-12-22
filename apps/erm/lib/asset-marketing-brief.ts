export const MDS_1_2 = "MDS.1.2"

export const defaultMandatoryLink = "https://www.imhogen.com/services/product"

export function isImhogenLink(value: string): boolean {
  try {
    const url = new URL(value.trim())

    return (
      url.hostname === "imhogen.com" || url.hostname.endsWith(".imhogen.com")
    )
  } catch {
    return false
  }
}
