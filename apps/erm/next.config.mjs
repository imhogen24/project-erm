/** @type {import('next').NextConfig} */
const nextConfig = {
  // Shared packages are TypeScript source; the app compiles them itself.
  transpilePackages: ["@imhogen/engine", "@imhogen/ui"],
  // Only for a build that browser tests run on. The typecheck job looks at the
  // types, and what is compiled is kept, so the next build does only what changed.
  ...(process.env.TEST_BUILD === "1" && {
    typescript: { ignoreBuildErrors: true },
    experimental: { turbopackFileSystemCacheForBuild: true },
  }),
  // The PDFs kept with the app are read from disk, so the route that sends
  // them is deployed with them.
  outputFileTracingIncludes: {
    "/api/projects/[projectId]/documents/[file]": ["./documents/**/*.pdf"],
  },
}

export default nextConfig
