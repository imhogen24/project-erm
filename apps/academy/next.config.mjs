/** @type {import('next').NextConfig} */
const nextConfig = {
  // Shared packages are TypeScript source; the app compiles them itself.
  transpilePackages: ["@imhogen/engine", "@imhogen/ui"],
  // Only for a build that browser tests run on. The typecheck job looks at the
  // types.
  ...(process.env.TEST_BUILD === "1" && {
    typescript: { ignoreBuildErrors: true },
  }),
  // The fonts of the PDFs are read from disk, so the routes that make them are deployed
  // with them.
  outputFileTracingIncludes: {
    "/api/minutes/[minutesId]/pdf": ["./fonts/*"],
    "/api/records/[recordId]/pdf": ["./fonts/*"],
    "/api/projects/[projectId]/thesis/pdf": ["./fonts/*"],
  },
}

export default nextConfig
