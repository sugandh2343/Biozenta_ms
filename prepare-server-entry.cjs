const { buildSync } = require("esbuild");
const { cpSync, readdirSync, mkdirSync } = require("node:fs");
const { join } = require("node:path");

buildSync({
  entryPoints: ["demo-host.ts"],
  outfile: "dist/server-entry.js",
  bundle: true,
  platform: "node",
  target: "node24",
  format: "cjs",
  tsconfig: "tsconfig.json",
  external: [
    "argon2", "playwright", "@electric-sql/pglite", "pg-native",
    "class-validator", "class-transformer",
    "@nestjs/microservices", "@nestjs/websockets",
  ],
  banner: {
    js: 'process.chdir(__dirname); process.env.BMC_ASSET_DIR = __dirname;',
  },
});
for (const file of readdirSync(".")) {
  if (file.endsWith(".sql")) cpSync(file, join("dist", file));
}
// Argon2 uses a native binding. Copy the installed platform's package and
// its runtime loaders from the build host into the deployable output.
for (const name of ["argon2", "@phc/format", "node-gyp-build", "playwright", "playwright-core"]) {
  const target = join("dist", "node_modules", name);
  mkdirSync(join(target, ".."), { recursive: true });
  cpSync(join("node_modules", name), target, { recursive: true });
}
