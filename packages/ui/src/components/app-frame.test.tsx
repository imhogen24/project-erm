import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime"
import { Fragment, isValidElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { AuthFrame } from "@imhogen/ui/components/auth-frame"
import { MobileBarFrame } from "@imhogen/ui/components/mobile-bar-frame"
import { SidebarFrame } from "@imhogen/ui/components/sidebar-frame"
import { SignInForm } from "@imhogen/ui/components/sign-in-form"
import { SignUpForm } from "@imhogen/ui/components/sign-up-form"

const nothing = () => undefined

// The buttons and forms ask for Next's router. Nothing here goes anywhere.
const router = {
  back: nothing,
  forward: nothing,
  refresh: nothing,
  push: nothing,
  replace: nothing,
  prefetch: nothing,
}

const html = (children: ReactNode) =>
  renderToStaticMarkup(
    <AppRouterContext.Provider value={router}>
      {children}
    </AppRouterContext.Provider>
  )

describe("the shared frames say only what their app passes in", () => {
  it("the page before a session", () => {
    const page = html(
      <AuthFrame
        app={{
          name: "Another App",
          logoAlt: "Another logo",
          art: { heading: "First line.", line: "Second line." },
        }}
        title="Sign in"
      >
        the form
      </AuthFrame>
    )

    for (const text of [
      "Another App",
      'alt="Another logo"',
      "First line.",
      "Second line.",
      "the form",
    ]) {
      expect(page).toContain(text)
    }

    expect(page).not.toMatch(/IMHO|ERM|workbooks/)
  })

  it("no way to a forgotten password on the sign-in form, unless the app has one", () => {
    const without = html(<SignInForm exampleEmail="name@app.example" />)

    const withOne = html(
      <SignInForm
        exampleEmail="name@app.example"
        forgotPasswordPath="/forgot-password"
      />
    )

    expect(without).not.toMatch(/forgot/i)
    expect(withOne).toContain('href="/forgot-password"')
  })

  it("the example email of the sign-in and sign-up forms", () => {
    for (const form of [
      <SignInForm key="in" exampleEmail="name@school.edu" />,
      <SignUpForm
        key="up"
        confirmPath="/welcome"
        exampleEmail="name@school.edu"
        nameRules={{ min: 1, tooShort: "Enter your name." }}
      />,
    ]) {
      expect(html(form)).toContain('placeholder="name@school.edu"')
      expect(html(form)).not.toContain("company.com")
    }
  })

  it("the sidebar and the phone top bar", () => {
    const sidebar = html(
      <SidebarFrame
        logoAlt="Another App"
        bell="the bell"
        name="Ama Owusu"
        detail="Student"
      >
        the links
      </SidebarFrame>
    )

    const bar = html(
      <MobileBarFrame logoAlt="Another App" bell="the bell">
        the links
      </MobileBarFrame>
    )

    for (const frame of [sidebar, bar]) {
      expect(frame).toContain('alt="Another App"')
      expect(frame).toContain("the bell")
      expect(frame).toContain("the links")
      expect(frame).toContain('aria-label="Sign out"')
      // One name for both looks, and just before Sign out.
      expect(frame.match(/title="Light or dark mode \(T\)"/g)).toHaveLength(1)
      expect(frame.indexOf('aria-label="Light or dark mode (T)"')).toBeLessThan(
        frame.indexOf('aria-label="Sign out"')
      )
      expect(frame).not.toMatch(/IMHO|ERM/)
    }

    expect(sidebar).toContain('aria-label="Close sidebar"')
    expect(sidebar).toContain("Ama Owusu")
    expect(sidebar).toContain("Student")
  })

  it("replaces the signed-in foot and Sign out when given a custom footer or end", () => {
    const sidebar = html(
      <SidebarFrame
        logoAlt="Another App"
        footer={<a href="/sign-in">Sign in</a>}
      >
        the links
      </SidebarFrame>
    )

    const bar = html(
      <MobileBarFrame logoAlt="Another App" end={<a href="/sign-up">Start</a>}>
        the links
      </MobileBarFrame>
    )

    for (const frame of [sidebar, bar]) {
      expect(frame).not.toContain("Light or dark mode")
    }

    expect(sidebar).toContain('href="/sign-in"')
    expect(sidebar).not.toContain('aria-label="Sign out"')
    expect(bar).toContain('href="/sign-up"')
    expect(bar).not.toContain('aria-label="Sign out"')
  })
})

// Every element a frame draws itself, and what is directly inside each.
function drawn(node: ReactNode): { type: unknown; inside: ReactNode[] }[] {
  if (Array.isArray(node)) {
    return node.flatMap(drawn)
  }

  if (!isValidElement<{ children?: ReactNode }>(node)) {
    return []
  }

  const { children } = node.props
  const inside = Array.isArray(children) ? children : [children]

  return [{ type: node.type, inside }, ...inside.flatMap(drawn)]
}

// React draws the whole page again (error 418) when a direct child of a plain
// element streams in late.
describe("what a shared frame is given", () => {
  it.each([
    [
      "the phone's top bar",
      MobileBarFrame({ logoAlt: "Logo", bell: "bell", children: "links" }),
    ],
    [
      "the sidebar",
      SidebarFrame({
        logoAlt: "Logo",
        bell: "bell",
        name: "Ama",
        children: "links",
      }),
    ],
  ])("is in a fragment with a key in %s", (_frame, tree) => {
    for (const given of ["bell", "links"]) {
      const holders = drawn(tree).filter(({ inside }) => inside.includes(given))

      expect(holders.map(({ type }) => type)).toEqual([Fragment])
    }
  })

  it("wraps custom footer and end in keyed fragments too", () => {
    const sidebar = SidebarFrame({
      logoAlt: "Logo",
      footer: "custom-foot",
      children: "links",
    })

    const bar = MobileBarFrame({
      logoAlt: "Logo",
      end: "custom-end",
      children: "links",
    })

    expect(
      drawn(sidebar)
        .filter(({ inside }) => inside.includes("custom-foot"))
        .map(({ type }) => type)
    ).toEqual([Fragment])

    expect(
      drawn(bar)
        .filter(({ inside }) => inside.includes("custom-end"))
        .map(({ type }) => type)
    ).toEqual([Fragment])
  })
})
