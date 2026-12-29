import { expect, test } from "./support/test"

import {
  makeAdmin,
  makeClient,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"

// From RDP-475: what IT/Admin sees on the invite form and the team page.
for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  test(`at ${viewport.width}px a refused invite brings its reason into view, each time`, async ({
    page,
  }) => {
    const admin = await makeAdmin()
    const project = await makeProject(`Boiler ${tag()}`)
    const client = await makeClient()

    await page.setViewportSize(viewport)
    await signIn(page, admin.email)
    await page.goto("/admin/invites")
    await page.getByLabel("Email").fill(client.email)
    await page.getByLabel("Name").fill(client.name)
    await page.getByLabel("Project", { exact: true }).click()
    await page.getByRole("option", { name: project.name }).click()
    await page.getByRole("checkbox", { name: "PM", exact: true }).click()

    const refusal = page.getByText(/This email belongs to a client account/)
    const create = page.getByRole("button", { name: "Create invite" })

    // The second try, with nothing changed, is refused with the same words.
    for (let each = 0; each < 2; each += 1) {
      await create.click()
      await expect(refusal).toBeFocused()
      await expect(refusal).toBeInViewport({ ratio: 1 })

      await create.scrollIntoViewIfNeeded()
      await expect(refusal).not.toBeInViewport()
    }

    // It goes once an answer changes, also one far below it.
    await page.getByRole("checkbox", { name: "PM", exact: true }).click()
    await expect(refusal).toHaveCount(0)
  })
}

test("at 375px a team tile keeps its width once somebody with a long name is chosen", async ({
  page,
}) => {
  const admin = await makeAdmin()
  const project = await makeProject(`Narrow ${tag()}`)

  const person = await makeQualified(
    `Nana Akosua Konadu Agyeman-Prempeh ${tag()}`,
    ["PM"]
  )

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, admin.email)
  await page.goto(`/admin/team/${project.id}`)

  const tile = page.getByRole("region", {
    name: "Project manager",
    exact: true,
  })

  const before = await tile.boundingBox()

  await tile.getByRole("combobox").click()
  await page.getByRole("option", { name: new RegExp(person.name) }).click()
  await expect(tile.getByRole("combobox")).toContainText(person.name)

  const after = await tile.boundingBox()

  expect(after?.width).toBe(before?.width)
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
