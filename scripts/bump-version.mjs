import fs from "node:fs";
import path from "node:path";

const arg = process.argv[2] ?? "patch";
const pkgPath = path.join(process.cwd(), "package.json");
const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
const cur = String(pkg.version);
const match = cur.match(/^(\d+)\.(\d+)\.(\d+)$/);
if (!match) throw new Error(`Unsupported current version: ${cur}`);
const [, maj, min, pat] = match.map(Number);

const next = /^\d+\.\d+\.\d+$/.test(arg)
  ? arg
  : ({ major: `${maj + 1}.0.0`, minor: `${maj}.${min + 1}.0`, patch: `${maj}.${min}.${pat + 1}` }[
      arg
    ] ??
    (() => {
      throw new Error("Version argument must be patch, minor, major, or an explicit x.y.z version");
    })());

pkg.version = next;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
console.log(`${cur} -> ${next}`);
