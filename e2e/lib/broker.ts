// SPDX-License-Identifier: GPL-3.0-or-later

// Stands in for the Google and Microsoft sign-in pages only. Those pages refuse
// an automated browser, so the extension's web auth flow is pointed here: the
// broker trades the test account's refresh token for a real access token at the
// provider and answers the way the sign-in page would. Every mail request the
// extension then makes goes to the real API with that token.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { google, microsoft } from "./env";

export const MICROSOFT_SCOPE = "https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.ReadWrite https://graph.microsoft.com/Mail.Send";

interface Token {
  accessToken: string;
  expiresAt: number;
}

async function exchange(url: string, form: Record<string, string>): Promise<Token> {
  const reply = await fetch(url, { method: "POST", body: new URLSearchParams(form) });
  const body = (await reply.json()) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!reply.ok || !body.access_token) throw new Error(`${body.error ?? reply.status}: ${body.error_description ?? "no access token returned"}`);
  return { accessToken: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 };
}

const sources: Record<string, () => Promise<Token>> = {
  "/google": () => exchange("https://oauth2.googleapis.com/token", { grant_type: "refresh_token", client_id: google.clientId, client_secret: google.clientSecret, refresh_token: google.refreshToken }),
  "/microsoft": () => exchange(`https://login.microsoftonline.com/${microsoft.tenant}/oauth2/v2.0/token`, { grant_type: "refresh_token", client_id: microsoft.clientId, refresh_token: microsoft.refreshToken, scope: MICROSOFT_SCOPE }),
};

// A token goes only to an extension's own web auth redirect, never to another local caller.
const EXTENSION_REDIRECT = /^https:\/\/[a-p]{32}\.chromiumapp\.org\/$/;

export async function startBroker(): Promise<{ url: string; close: () => Promise<void> }> {
  const cache = new Map<string, Token>();

  const server = createServer(async (request, response) => {
    const { pathname, searchParams } = new URL(request.url ?? "/", "http://broker");
    const source = sources[pathname];
    const redirect = searchParams.get("redirect_uri") ?? "";
    if (!source || !EXTENSION_REDIRECT.test(redirect)) {
      response.writeHead(404).end();
      return;
    }
    const fragment = new URLSearchParams({ state: searchParams.get("state") ?? "" });
    try {
      let token = cache.get(pathname);
      if (!token || token.expiresAt - Date.now() < 5 * 60_000) {
        token = await source();
        cache.set(pathname, token);
      }
      fragment.set("access_token", token.accessToken);
      fragment.set("token_type", "Bearer");
      fragment.set("expires_in", String(Math.floor((token.expiresAt - Date.now()) / 1000)));
    } catch (reason) {
      // Reported the way a provider reports a refused sign-in, so the popup shows the reason.
      fragment.set("error", "broker_error");
      fragment.set("error_description", reason instanceof Error ? reason.message : String(reason));
    }
    response.writeHead(302, { location: `${redirect}#${fragment}` }).end();
  });

  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise<void>((done) => server.close(() => done())) };
}
