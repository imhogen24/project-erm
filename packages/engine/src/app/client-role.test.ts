import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { mayComment } from "../comments/comments"
import { testApp } from "../testing/test-app"

import {
  clientRoles,
  defineApp,
  isClientRole,
  type AppDefinition,
} from "./app-definition"

// The test app with its Visitor reading F1, so only being the client keeps a
// Visitor out of the team's comments.
const withClient: AppDefinition = {
  ...testApp,
  access: { ...testApp.access, matrix: { F1: { Visitor: "RO" } } },
}

afterAll(() => {
  defineApp(testApp)
})

describe("an app with a client role", () => {
  beforeEach(() => defineApp(withClient))

  it("treats that role alone as the client", () => {
    expect(withClient.roles.filter(isClientRole)).toEqual(["Visitor"])
    expect(clientRoles()).toEqual(["Visitor"])
    expect(mayComment(["Visitor"], "F1")).toBe(false)
  })
})

describe("an app with no client role", () => {
  beforeEach(() => defineApp({ ...withClient, clientRole: undefined }))

  it("treats nobody as a client", () => {
    expect(withClient.roles.filter(isClientRole)).toEqual([])
    expect(clientRoles()).toEqual([])
    expect(mayComment(["Visitor"], "F1")).toBe(true)
  })
})
