// Builds dist/weee-shared-match-<version>.zip for the Chrome Web Store.
// manifest.json sits at the zip root; source SVGs and macOS metadata are left out.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const extension = path.join(root, "extension");
const manifest = JSON.parse(readFileSync(path.join(extension, "manifest.json"), "utf8"));
if (!/^\d+(\.\d+){0,3}$/.test(manifest.version)) throw new Error(`Invalid manifest version: ${manifest.version}`);

const dist = path.join(root, "dist");
const output = path.join(dist, `weee-shared-match-${manifest.version}.zip`);
mkdirSync(dist, { recursive: true });
rmSync(output, { force: true });
execFileSync("zip", ["-r", "-X", "-q", output, ".", "-x", "*.svg", "*.DS_Store", "*/.DS_Store"], { cwd: extension, stdio: "inherit" });
console.log(`${path.relative(root, output)} (${(statSync(output).size / 1024).toFixed(1)} KB, version ${manifest.version})`);
