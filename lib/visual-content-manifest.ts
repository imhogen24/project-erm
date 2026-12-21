export const MDS_1_3 = "MDS.1.3"

export const YES = "Yes"

export const NO = "No"

export const yesNo = [YES, NO] as const

export const assetTypes = ["3D Render", "Photo"] as const

export function isImageFileRef(value: string): boolean {
  return /\.(png|jpe?g|webp)(\?|$)/i.test(value)
}

export function isVideoFileRef(value: string): boolean {
  return /\.(mp4|mov)(\?|$)/i.test(value)
}
