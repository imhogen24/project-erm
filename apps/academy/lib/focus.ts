// Moves the keyboard on once a button that had it is gone from the page, such as
// Sign once it is signed: to the first of `ids` still there. Someone who went
// elsewhere meanwhile is left where they are. Waits for a dialog to let go of the
// focus first.
export function focusFirstOf(ids: readonly string[]): void {
  setTimeout(() => {
    if (document.activeElement !== document.body) {
      return
    }

    ids
      .map((id) => document.getElementById(id))
      .find((element) => element !== null)
      ?.focus()
  })
}
