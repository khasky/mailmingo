// SPDX-License-Identifier: GPL-3.0-or-later

import { existsSync } from "node:fs";
import { resolve } from "node:path";

// Local credentials live in .env.e2e (untracked); CI supplies the same names as secrets.
const file = resolve(".env.e2e");
if (existsSync(file)) process.loadEnvFile(file);

const read = (name: string): string => process.env[name]?.trim() ?? "";
const unset = (names: string[]): string[] => names.filter((name) => !read(name));

/** With E2E_REQUIRE_ALL=1 a provider without credentials fails instead of being skipped. */
export const REQUIRE_ALL = read("E2E_REQUIRE_ALL") === "1";

export const google = {
  clientId: read("E2E_GOOGLE_CLIENT_ID"),
  clientSecret: read("E2E_GOOGLE_CLIENT_SECRET"),
  refreshToken: read("E2E_GOOGLE_REFRESH_TOKEN"),
  missing: unset(["E2E_GOOGLE_CLIENT_ID", "E2E_GOOGLE_CLIENT_SECRET", "E2E_GOOGLE_REFRESH_TOKEN"]),
};

export const microsoft = {
  clientId: read("E2E_MICROSOFT_CLIENT_ID"),
  refreshToken: read("E2E_MICROSOFT_REFRESH_TOKEN"),
  tenant: read("E2E_MICROSOFT_TENANT") || "common",
  missing: unset(["E2E_MICROSOFT_CLIENT_ID", "E2E_MICROSOFT_REFRESH_TOKEN"]),
};

export const proton = {
  username: read("E2E_PROTON_USERNAME"),
  password: read("E2E_PROTON_PASSWORD"),
  missing: unset(["E2E_PROTON_USERNAME", "E2E_PROTON_PASSWORD"]),
};
