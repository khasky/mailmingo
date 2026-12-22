// SPDX-License-Identifier: GPL-3.0-or-later

import { execFileSync } from "node:child_process";
import { startBroker } from "./lib/broker";

// Builds the extension the specs load: the real Gmail, Graph and Proton APIs,
// with only the two sign-in pages replaced by the token broker. A WXT_ variable
// the caller already set wins, which is how the suite is pointed at another backend.
export default async function globalSetup(): Promise<() => Promise<void>> {
  const broker = await startBroker();
  execFileSync(process.execPath, ["node_modules/wxt/bin/wxt.mjs", "build", "-b", "chrome", "--mode", "e2e"], {
    stdio: ["ignore", "ignore", "inherit"],
    env: {
      WXT_GOOGLE_AUTH_URL: `${broker.url}/google`,
      WXT_MICROSOFT_AUTH_URL: `${broker.url}/microsoft`,
      // The broker never reads the client ID, but the extension asks for one without a built-in one.
      WXT_GOOGLE_CLIENT_ID: "e2e",
      WXT_MICROSOFT_CLIENT_ID: "e2e",
      ...process.env,
    },
  });
  return broker.close;
}
