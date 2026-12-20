// SPDX-License-Identifier: GPL-3.0-or-later

// Gets a refresh token for the Gmail test account and stores it in .env.e2e.
// Run it once, sign in as the test account in the page it names, and close the tab.
// Usage: pnpm e2e:token:google
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { save, settings } from "./env-file.mjs";

const { E2E_GOOGLE_CLIENT_ID: clientId, E2E_GOOGLE_CLIENT_SECRET: clientSecret } = settings("E2E_GOOGLE_CLIENT_ID", "E2E_GOOGLE_CLIENT_SECRET");
const verifier = randomBytes(48).toString("base64url");
const state = randomBytes(16).toString("base64url");

const server = createServer(async (request, response) => {
  const { searchParams } = new URL(request.url ?? "/", "http://127.0.0.1");
  const code = searchParams.get("code");
  if (!code || searchParams.get("state") !== state) {
    response.writeHead(400).end(searchParams.get("error") ?? "Not the sign-in this script started.");
    return;
  }
  const reply = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: clientId, client_secret: clientSecret, code_verifier: verifier, redirect_uri: redirect() }),
  });
  const body = await reply.json();
  if (!body.refresh_token) {
    response.writeHead(500).end("Google returned no refresh token.");
    console.error(`Google returned no refresh token: ${body.error ?? reply.status} ${body.error_description ?? ""}`);
    process.exit(1);
  }
  response.end("Done. You can close this tab.");
  save("E2E_GOOGLE_REFRESH_TOKEN", body.refresh_token);
  server.close();
});

const redirect = () => `http://127.0.0.1:${server.address().port}`;

server.listen(0, "127.0.0.1", () => {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect(),
    response_type: "code",
    scope: "https://www.googleapis.com/auth/gmail.modify",
    access_type: "offline",
    // Google hands out a refresh token only on a fresh consent.
    prompt: "consent",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    state,
  }).toString();
  console.log(`Open this page and sign in as the Gmail test account:\n\n${url}\n`);
});
