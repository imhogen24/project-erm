/** @type {import('next').NextConfig} */
const nextConfig = {
  // Shared packages are TypeScript source; the app compiles them itself.
  transpilePackages: ["@imhogen/engine", "@imhogen/ui"],
  // Only for a build that browser tests run on. The typecheck job looks at the
  // types.
  ...(process.env.TEST_BUILD === "1" && {
    typescript: { ignoreBuildErrors: true },
  }),
  // The PDFs kept with the app are read from disk, so the route that sends
  // them is deployed with them.
  outputFileTracingIncludes: {
    "/api/projects/[projectId]/documents/[file]": ["./documents/**/*.pdf"],
    // The font of D1.1's PDF, read from disk by both routes that make it. With stars, as
    // Turbopack may read [projectId] as one of these letters and then add nothing.
    "/api/records/*/pdf": ["./fonts/*"],
    "/api/projects/*/tools/*/pdf": ["./fonts/*"],
  },
}

export default nextConfig
