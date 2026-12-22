/** @type {import('next').NextConfig} */
const nextConfig = {
  // Shared packages are TypeScript source; the app compiles them itself.
  transpilePackages: ["@imhogen/engine", "@imhogen/ui"],
  // The PDFs kept with the app are read from disk, so the route that sends
  // them is deployed with them.
  outputFileTracingIncludes: {
    "/api/projects/[projectId]/documents/[file]": ["./documents/**/*.pdf"],
  },
}

export default nextConfig
