import { addNotification, makePerson, makeStaff, signIn } from "./support/data"
import { expect, test } from "./support/test"

test("IMHOGEN's staff are not asked to set up an account, and the bell says why a request came to them", async ({
  page,
}) => {
  const staff = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(staff.email)
  await addNotification(
    staff.id,
    "Confirm a supervisor for Bench-Top Meat Slicer",
    new Date(),
    "/supervisors",
    "Independent team"
  )

  await signIn(page, staff.email, "Supervisors to confirm")
  await page.goto("/welcome")
  await expect(page).toHaveURL("/supervisors")

  // Other tests ask for supervisors at the same time, which tells every staff
  // member.
  const item = page
    .getByTestId("notification-item")
    .filter({ hasText: "Bench-Top Meat Slicer" })

  await page.locator('[data-testid="notification-bell"]:visible').click()
  await expect(item).toContainText("Independent team")

  await page.goto("/groups")
  await page.locator('[data-testid="notification-bell"]:visible').click()
  await item.click()
  await expect(page).toHaveURL("/supervisors")
})
