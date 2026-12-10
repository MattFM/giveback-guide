#!/usr/bin/env node
/**
 * Fetch the GeoNames extracts the location gazetteer needs.
 *
 * .cache is disposable, so this is the one step that makes Stage 2 reproducible:
 * without it, build-locations.mjs has nothing to resolve against.
 *
 * Downloads into .cache/geonames (gitignored) and unzips in place. About 20 MB.
 *
 * Usage: node scripts/migration/download-geonames.mjs
 */

import { execFileSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

const dir = path.join(process.cwd(), ".cache", "geonames");
mkdirSync(dir, { recursive: true });

const BASE = "https://download.geonames.org/export/dump";
const PLAIN = ["admin1CodesASCII.txt", "admin2Codes.txt", "countryInfo.txt"];
const ZIPPED = ["cities1000"];

async function download(file) {
  const target = path.join(dir, file);
  if (existsSync(target)) {
    console.log(`  ${file} already present`);
    return;
  }
  const response = await fetch(`${BASE}/${file}`);
  if (!response.ok) throw new Error(`${file} -> ${response.status}`);
  await new Promise((resolve, reject) => {
    const stream = createWriteStream(target);
    response.body.pipeTo(new WritableStream({
      write(chunk) {
        stream.write(chunk);
      },
      close() {
        stream.end();
        resolve();
      },
      abort(error) {
        reject(error);
      },
    })).catch(reject);
  });
  console.log(`  ${file} downloaded`);
}

for (const file of PLAIN) await download(file);
for (const name of ZIPPED) {
  await download(`${name}.zip`);
  const zip = path.join(dir, `${name}.zip`);
  const txt = path.join(dir, `${name}.txt`);
  if (!existsSync(txt)) {
    execFileSync("unzip", ["-o", "-q", zip], { cwd: dir });
    console.log(`  ${name}.txt extracted`);
  } else {
    console.log(`  ${name}.txt already extracted`);
  }
}

// Sanity check rather than trust.
for (const file of [...PLAIN, "cities1000.txt"]) {
  const rows = (await readFile(path.join(dir, file), "utf8")).split("\n").filter(Boolean).length;
  console.log(`  ${file.padEnd(22)} ${rows} rows`);
}
