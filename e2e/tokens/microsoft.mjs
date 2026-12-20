// SPDX-License-Identifier: GPL-3.0-or-later

// Gets a refresh token for the Outlook test account through the device code
// flow and stores it in .env.e2e. Microsoft keeps such a token valid for 90
// days, so this is run again before it lapses.
// Usage: pnpm e2e:token:microsoft
import { save, settings } from "./env-file.mjs";

const { E2E_MICROSOFT_CLIENT_ID: clientId } = settings("E2E_MICROSOFT_CLIENT_ID");
const tenant = process.env.E2E_MICROSOFT_TENANT?.trim() || "common";
const authority = `https://login.microsoftonline.com/${tenant}/oauth2/v2.0`;
const scope = "offline_access https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.ReadWrite https://graph.microsoft.com/Mail.Send";

const post = async (path, form) => (await fetch(`${authority}/${path}`, { method: "POST", body: new URLSearchParams(form) })).json();

const device = await post("devicecode", { client_id: clientId, scope });
if (!device.device_code) {
  console.error(`Microsoft refused the request: ${device.error ?? "unknown error"} ${device.error_description ?? ""}`);
  process.exit(1);
}
console.log(`${device.message}\nSign in as the Outlook test account.\n`);

const deadline = Date.now() + device.expires_in * 1000;
while (Date.now() < deadline) {
  await new Promise((done) => setTimeout(done, (device.interval ?? 5) * 1000));
  const token = await post("token", { grant_type: "urn:ietf:params:oauth:grant-type:device_code", client_id: clientId, device_code: device.device_code });
  if (token.refresh_token) {
    save("E2E_MICROSOFT_REFRESH_TOKEN", token.refresh_token);
    process.exit(0);
  }
  if (token.error !== "authorization_pending" && token.error !== "slow_down") {
    console.error(`Microsoft refused the sign-in: ${token.error} ${token.error_description ?? ""}`);
    process.exit(1);
  }
}
console.error("The code expired before the sign-in was finished.");
process.exit(1);
