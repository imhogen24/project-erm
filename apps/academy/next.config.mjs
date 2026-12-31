/** @type {import('next').NextConfig} */
const nextConfig = {
  // Shared packages are TypeScript source; the app compiles them itself.
  transpilePackages: ["@imhogen/engine", "@imhogen/ui"],
  // Only for a build that browser tests run on. The typecheck job looks at the
  // types.
  ...(process.env.TEST_BUILD === "1" && {
    typescript: { ignoreBuildErrors: true },
  }),
  // The addresses that IMHOGEN's documents and its own website name for pages of Academy.
  // These run before the sign-in check, so they lead on for everybody.
  redirects: () =>
    [
      ["/pricing", "/plans"],
      ["/academy/pricing", "/plans"],
      ["/academy/about", "/about"],
      ["/academy/feedback", "/feedback"],
      ["/academy/delivery-and-refund-policy", "/delivery-and-refund-policy"],
    ].map(([source, destination]) => ({
      source,
      destination,
      permanent: true,
    })),
  // Import data sends a file of up to 1 MB with what goes with it, and the default for all
  // of it is 1 MB.
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
  // The fonts of the PDFs are read from disk, so the routes that make them are deployed
  // with them.
  outputFileTracingIncludes: {
    "/api/minutes/[minutesId]/pdf": ["./fonts/*"],
    "/api/records/[recordId]/pdf": ["./fonts/*"],
    // And the library that opens attached files in a process of its own. With a star, as
    // Turbopack reads [projectId] as one of these letters and then adds nothing.
    "/api/projects/*/slides/pdf": ["./fonts/*"],
    "/api/projects/*/thesis/pdf": [
      "./fonts/*",
      "../../node_modules/pdf-lib/dist/pdf-lib.min.js",
    ],
    // Making the PDFs attached to an email on send, sample pictures and PDFs included.
    "/projects/*/emails/*": [
      "./fonts/*",
      "../../node_modules/pdf-lib/dist/pdf-lib.min.js",
      "../../packages/engine/src/pdf/attached-files-helper.mjs",
      "./public/seed-files/*",
    ],
    // The PDF of the sample sent email.
    "/api/emails/*/files/*": ["./public/seed-files/*.pdf"],
    // The sample drawings, which the pictures of a portfolio page are read from.
    "/p/*/pictures/*": ["./public/seed-files/*.png"],
  },
}

export default nextConfig
