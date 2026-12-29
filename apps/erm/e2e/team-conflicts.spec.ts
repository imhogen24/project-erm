import { expect, test } from "./support/test"

import { conclusionQuestions } from "@/lib/risk"
import {
  accountOf,
  addRecord,
  giveRoles,
  makeAdmin,
  makeInvite,
  makePerson,
  makeProject,
  makeQualified,
  signIn,
  tag,
} from "./support/data"

function d111Payload(signerId: string) {
  return {
    primaryObjective: "Assess technical and schedule risks.",
    risks: [
      {
        category: "Timeline",
        description: "Tight delivery window.",
        probability: "H",
        impact: "H",
        mitigation: "Agree phased milestones.",
        owner: "Project Manager",
      },
    ],
    conclusionQuestions: conclusionQuestions.map((question) => ({
      question,
      status: "Yes, Conditional",
      remarks: "Manageable.",
    })),
    overallRiskProfile: "Manageable with conditions.",
    goNoGoDecision: "Conditional Go",
    assessorSignature: {
      signedBy: signerId,
      signedAt: "2026-10-02T10:00:00.000Z",
    },
  }
}

test("inviting both PM and LE on one project is refused, while All projects works, and inviting the PM as LE is refused", async ({
  page,
}) => {
  const admin = await makeAdmin()
  const project = await makeProject(`InviteConflict ${tag()}`)
  const pm = await makePerson(`Ama ${tag()}`)

  await giveRoles(pm.id, project.id, ["PM"])
  await signIn(page, admin.email)
  await page.goto("/admin/invites")

  // Asking for both PM and LE on one project is refused.
  await page.getByLabel("Email").fill(`both-${tag()}@example.com`)
  await page.getByLabel("Name").fill("Both Roles")
  await page.getByRole("combobox", { name: "Project" }).click()
  await page.getByRole("option", { name: new RegExp(project.name) }).click()
  await page.getByRole("checkbox", { name: "PM", exact: true }).click()
  await page.getByRole("checkbox", { name: "LE", exact: true }).click()
  await page.getByRole("button", { name: "Create invite" }).click()

  await expect(
    page.getByText(
      "One person cannot be Project Manager and Lead Engineer of the same project."
    )
  ).toBeVisible()

  // Switching to All projects clears the error and allows both qualifications.
  await page.getByRole("radio", { name: "All projects" }).click()
  await expect(
    page.getByText(/One person cannot be Project Manager/)
  ).toHaveCount(0)
  await page.getByRole("button", { name: "Create invite" }).click()
  await expect(page.getByLabel("Invite link")).toBeVisible()

  // Inviting the project's PM as LE is refused with their name.
  await page.getByLabel("Email").fill(pm.email)
  await page.getByLabel("Name").fill(pm.name)
  await page.getByRole("radio", { name: "One project" }).click()
  await page.getByRole("combobox", { name: "Project" }).click()
  await page.getByRole("option", { name: new RegExp(project.name) }).click()
  await page.getByRole("checkbox", { name: "PM", exact: true }).click()
  await page.getByRole("button", { name: "Create invite" }).click()

  await expect(
    page.getByText(
      `${pm.name} is the Project Manager of this project, so they cannot be its Lead Engineer.`
    )
  ).toBeVisible()
})

test("an LE invite sent before the project got its LE is refused on accept and leaves no account behind", async ({
  page,
}) => {
  const admin = await makeAdmin()
  const project = await makeProject(`LateAccept ${tag()}`)
  const email = `late-le-${tag()}@example.com`

  const invite = await makeInvite(admin.id, project.id, {
    email,
    name: "Late Engineer",
    roles: ["LE"],
  })

  // Another person becomes LE before the link is opened.
  await giveRoles((await makePerson(`Kojo ${tag()}`)).id, project.id, ["LE"])

  await page.goto(`/invite/${invite.token}`)
  await page.getByLabel("Password", { exact: true }).fill("long-enough-password")
  await page.getByLabel("Confirm password").fill("long-enough-password")
  await page.getByRole("button", { name: "Create account" }).click()

  await expect(
    page.getByText(
      "This project already has a Lead Engineer. Ask IT/Admin for a new invite."
    )
  ).toBeVisible()
  expect(await accountOf(email)).toBeUndefined()
})

test("stuck D1.11 explains why nobody can approve, and recovers when PM loses LE, withdraws, LE signs and submits, and PM approves", async ({
  page,
}) => {
  const admin = await makeAdmin()
  const project = await makeProject(`StuckWithdraw ${tag()}`)
  const ama = await makePerson(`Ama ${tag()}`)
  const kojo = await makePerson(`Kojo ${tag()}`)
  const om = await makePerson(`Kwabena ${tag()}`)

  await giveRoles(ama.id, project.id, ["PM", "LE"])
  await giveRoles(kojo.id, project.id, ["LE"])
  await giveRoles(om.id, project.id, ["OM"])
  await addRecord(project.id, "D1.11", "submitted", {
    payload: d111Payload(ama.id),
    submittedBy: ama.id,
    submittedAt: new Date(),
  })

  // PM (who submitted) sees the submitter message and Withdraw, no Approve.
  await signIn(page, ama.email)
  await page.goto(`/projects/${project.id}/tools/D1.11`)
  await expect(
    page.getByText(
      "You submitted this, and nobody else on this project can approve it. Ask IT/Admin to change the team."
    )
  ).toBeVisible()
  await expect(page.getByRole("button", { name: "Withdraw" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0)

  // Another reader sees the third-person message and no buttons.
  await page.context().clearCookies()
  await signIn(page, kojo.email)
  await page.goto(`/projects/${project.id}/tools/D1.11`)
  await expect(
    page.getByText(
      `Only ${ama.name} can approve this, and they submitted it. Ask IT/Admin to change the team.`
    )
  ).toBeVisible()
  await expect(page.getByRole("button", { name: "Withdraw" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0)

  // IT/Admin removes Ama from Lead engineer.
  await page.context().clearCookies()
  await signIn(page, admin.email)
  await page.goto(`/admin/team/${project.id}`)
  await page
    .getByRole("region", { name: "Lead engineer", exact: true })
    .getByRole("button", { name: `Remove ${ama.name}` })
    .click()
  await expect(
    page
      .getByRole("region", { name: "Lead engineer", exact: true })
      .getByText(ama.name)
  ).toHaveCount(0)

  // Ama withdraws D1.11; because she can no longer write it, its signature is cleared.
  await page.context().clearCookies()
  await signIn(page, ama.email)
  await page.goto(`/projects/${project.id}/tools/D1.11`)
  await page.getByRole("button", { name: "Withdraw" }).click()
  await page.getByRole("button", { name: "Yes, withdraw" }).click()
  await expect(page.getByText("Not signed yet")).toBeVisible()

  // Kojo (remaining LE) signs and submits D1.11.
  await page.context().clearCookies()
  await signIn(page, kojo.email)
  await page.goto(`/projects/${project.id}/tools/D1.11`)
  await page.getByRole("button", { name: "Sign Assessor Signature" }).click()
  await expect(page.getByText(new RegExp(`Signed by ${kojo.name}`))).toBeVisible()
  await page.getByRole("button", { name: "Submit for approval" }).click()
  await expect(page.getByText("Submitted.")).toBeVisible()

  // Ama (PM) now sees Approve, no stuck message, and approves D1.11.
  await page.context().clearCookies()
  await signIn(page, ama.email)
  await page.goto(`/projects/${project.id}/tools/D1.11`)
  await expect(page.getByText(/nobody else on this project/)).toHaveCount(0)
  await page.getByRole("button", { name: "Approve" }).click()
  await expect(page.getByText("Approved.")).toBeVisible()
})

test("stuck D1.11 also recovers when another person becomes PM and approves it", async ({
  page,
}) => {
  const admin = await makeAdmin()
  const project = await makeProject(`StuckNewPm ${tag()}`)
  const ama = await makePerson(`Ama ${tag()}`)
  const newPm = await makeQualified(`Esi ${tag()}`, ["PM"])

  await giveRoles(ama.id, project.id, ["PM", "LE"])
  await addRecord(project.id, "D1.11", "submitted", {
    payload: d111Payload(ama.id),
    submittedBy: ama.id,
    submittedAt: new Date(),
  })

  // IT/Admin swaps PM to Esi.
  await signIn(page, admin.email)
  await page.goto(`/admin/team/${project.id}`)

  const pmSection = page.getByRole("region", {
    name: "Project manager",
    exact: true,
  })

  await pmSection.getByRole("button", { name: `Remove ${ama.name}` }).click()
  await pmSection.getByRole("combobox").click()
  await page.getByRole("option", { name: new RegExp(newPm.name) }).click()
  await pmSection.getByRole("button", { name: "Assign" }).click()
  await expect(pmSection.getByText(newPm.name)).toBeVisible()

  // Esi opens D1.11, sees Approve with no stuck message, and approves it.
  await page.context().clearCookies()
  await signIn(page, newPm.email)
  await page.goto(`/projects/${project.id}/tools/D1.11`)
  await expect(page.getByText(/can approve this/)).toHaveCount(0)
  await page.getByRole("button", { name: "Approve" }).click()
  await expect(page.getByText("Approved.")).toBeVisible()
})
