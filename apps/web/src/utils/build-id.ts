// Build number (commit, 7 characters), inserted at build time (build.ts). Local without a build: "dev".
export const BUILD_ID: string = process.env.BUILD_ID || "dev";
