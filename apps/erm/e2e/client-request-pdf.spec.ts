import { expect, test } from "./support/test"

import {
  addClientRequest,
  addRecord,
  giveRoles,
  makePerson,
  makeProject,
  signIn,
  tag,
} from "./support/data"

async function setUp() {
  const project = await makeProject(`Trailer ${tag()}`)

  await addClientRequest(project.id, {
    organization_name: "Tema Foods Ltd",
    project_title: "Freezer trailer",
  })

  const recordId = await addRecord(project.id, "D1.1", "locked")

  return { project, recordId }
}

test("the OM exports D1.1 from its page, with the client's answers there", async ({
  page,
}) => {
  const { project, recordId } = await setUp()
  const om = await makePerson(`Kwabena ${tag()}`)

  await giveRoles(om.id, project.id, ["OM"])
  await signIn(page, om.email)
  await page.goto(`/projects/${project.id}/tools/D1.1`)

  await expect(page.getByText("Freezer trailer")).toBeVisible()
  await expect(page.getByText("Not given").first()).toBeVisible()
  await expect(page.getByRole("link", { name: "Export PDF" })).toHaveAttribute(
    "href",
    `/api/records/${recordId}/pdf`
  )

  const response = await page.request.get(`/api/records/${recordId}/pdf`)

  expect(response.status()).toBe(200)
  expect(response.headers()["content-type"]).toBe("application/pdf")
})

test("a Finance Officer and somebody from another project get not found for D1.1's PDF", async ({
  browser,
}) => {
  const { project, recordId } = await setUp()
  const elsewhere = await makeProject(`Mill ${tag()}`)
  const finance = await makePerson(`Fay ${tag()}`)
  const stranger = await makePerson(`Ola ${tag()}`)

  await giveRoles(finance.id, project.id, ["FO"])
  await giveRoles(stranger.id, elsewhere.id, ["OM"])

  for (const person of [finance, stranger]) {
    const page = await browser.newPage()

    await signIn(page, person.email)

    for (const address of [
      `/api/records/${recordId}/pdf`,
      `/api/projects/${project.id}/tools/D1.1/pdf`,
    ]) {
      expect((await page.request.get(address)).status()).toBe(404)
    }

    await page.close()
  }
})
