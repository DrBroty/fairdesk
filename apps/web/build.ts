import { build } from "bun";
import twPlugin from "bun-plugin-tailwind";
import { cp, rm } from "node:fs/promises";
import path from "node:path";

// build number: commit (Docker: GIT_SHA, local: git), 7 characters
function commit() {
  const env = process.env.GIT_SHA;
  if (env && env !== "unknown") return env;
  try {
    return Bun.spawnSync(["git", "rev-parse", "HEAD"], { cwd: import.meta.dir }).stdout.toString().trim() || "dev";
  } catch {
    return "dev";
  }
}
const BUILD_ID = commit().slice(0, 7);

const outdir = path.join(import.meta.dir, "dist");
await rm(outdir, { recursive: true, force: true });

const result = await build({
  entrypoints: [path.join(import.meta.dir, "src/index.html")],
  outdir,
  plugins: [twPlugin],
  minify: true,
  target: "browser",
  // no source maps: the source code is linked in the footer
  sourcemap: "none",
  splitting: true,
  // absolute paths, otherwise /artikel/<name> loads the files from /artikel/…
  publicPath: "/",
  define: { "process.env.NODE_ENV": JSON.stringify("production"), "process.env.BUILD_ID": JSON.stringify(BUILD_ID) },
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

await cp(path.join(import.meta.dir, "public"), outdir, { recursive: true });

// manifest + icons go into the head (they point to public/, the bundler must not resolve them)
const PUBLIC_HEAD = [
  '<link rel="manifest" href="/manifest.webmanifest" />',
  '<link rel="icon" href="/icon.svg?v=2" type="image/svg+xml" />',
  '<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2" />',
].join("");
const indexFile = path.join(outdir, "index.html");
const html = await Bun.file(indexFile).text();
if (!html.includes("PUBLIC_HEAD")) throw new Error("Platzhalter PUBLIC_HEAD fehlt in index.html");
await Bun.write(indexFile, html.replace(/<!--\s*PUBLIC_HEAD[^>]*-->/, PUBLIC_HEAD));
console.info(`Fertig: ${result.outputs.length} Dateien in dist/ (Build ${BUILD_ID})`);
