import type { OnSiteInput } from "@imhogen/engine/fields/on-site-signature"
import type { RowSignature } from "@imhogen/engine/fields/row-signature"

type Refused = { status: "error"; message: string }

const reload: Refused = { status: "error", message: "Reload and try again." }

type SignRow<Result> = (
  values: RowSignature & {
    recordId: string
    submittedAt: string | null
    updatedAt: string
    onSite: OnSiteInput
  }
) => Promise<Result>

type SignField<Result> = (values: {
  recordId: string
  fieldKey: string
  onSite: OnSiteInput & { updatedAt: string }
}) => Promise<Result>

// Saves what was drawn on the signing pad: a table row's signature with
// `signRow`, any other with `sign`. A screen is given only what its tool needs,
// so a row never asks for `sign`.
export async function signOnPad<Result>({
  recordId,
  submittedAt,
  pad: { fieldKey, updatedAt, cell },
  signed,
  signRow,
  sign,
}: {
  recordId: string | undefined
  submittedAt: string | null
  pad: { fieldKey: string; updatedAt: string; cell?: RowSignature }
  signed: OnSiteInput
  signRow?: SignRow<Result>
  sign?: SignField<Result>
}): Promise<Result | Refused> {
  if (!recordId) {
    return reload
  }

  if (cell) {
    return signRow
      ? signRow({
          recordId,
          ...cell,
          submittedAt,
          updatedAt,
          onSite: signed,
        })
      : reload
  }

  return sign
    ? sign({ recordId, fieldKey, onSite: { ...signed, updatedAt } })
    : reload
}
