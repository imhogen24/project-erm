import { EngineError } from "@imhogen/engine/errors"

// What finance staff see when a voucher cannot be made or changed. An input error is
// `invalidInput`, as for a workspace.

// The same for a voucher that does not exist and for someone who is not finance staff,
// so nobody can tell that one exists.
export const voucherNotFound = () =>
  new EngineError("NOT_FOUND", "Page not found")

export const alreadyStopped = () =>
  new EngineError("INVALID_STATE", "This voucher is stopped already.")

export const createdOtherwise = () =>
  new EngineError(
    "INVALID_STATE",
    "This voucher was created already, with other answers. Close this and find it in the list."
  )
