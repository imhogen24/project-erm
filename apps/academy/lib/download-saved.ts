import { saveAll } from "@imhogen/ui/components/leave-guard"

// Downloads a file made of the page, without leaving it. What was just typed is saved
// first, so the file has it. When that fails nothing downloads, and the form says why.
export async function downloadSaved(href: string) {
  if (!(await saveAll())) {
    return
  }

  const link = document.createElement("a")

  link.href = href
  link.download = ""
  link.click()
}
