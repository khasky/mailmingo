// SPDX-License-Identifier: GPL-3.0-or-later

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const file = resolve(".env.e2e");

/** Reads the named settings from .env.e2e, stopping with a message when one is not set. */
export function settings(...names) {
  if (existsSync(file)) process.loadEnvFile(file);
  const missing = names.filter((name) => !process.env[name]?.trim());
  if (missing.length) {
    console.error(`Set ${missing.join(", ")} in .env.e2e first (see e2e/README.md).`);
    process.exit(1);
  }
  return Object.fromEntries(names.map((name) => [name, process.env[name].trim()]));
}

/** Writes one setting into .env.e2e, replacing an earlier value. The value is never printed. */
export function save(name, value) {
  const lines = existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/) : [];
  const kept = lines.filter((line) => !line.startsWith(`${name}=`));
  while (kept.at(-1) === "") kept.pop();
  writeFileSync(file, `${[...kept, `${name}=${value}`].join("\n")}\n`);
  console.log(`Saved ${name} to .env.e2e`);
}
