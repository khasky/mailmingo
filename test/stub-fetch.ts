// SPDX-License-Identifier: GPL-3.0-or-later

import { vi } from "vitest";
import { GMAIL_API, GRAPH_API, PROTON_API } from "../src/shared/config";
import type { createMock } from "./mock-server.mjs";

/** Routes the providers' `fetch` calls to the mock instead of the network. */
export function stubFetch(mock: Awaited<ReturnType<typeof createMock>>): void {
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const url = String(input);
    const path = url.startsWith(PROTON_API) ? `/proton${url.slice(PROTON_API.length)}` : url.startsWith(GRAPH_API) ? `/graph${url.slice(GRAPH_API.length)}` : url.startsWith(GMAIL_API) ? `/gmail${url.slice(GMAIL_API.length)}` : url;
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([name, value]) => [name.toLowerCase(), value]));
    const reply = mock.handle(init.method ?? "GET", path, headers, init.body ? JSON.parse(init.body as string) : undefined);
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  });
}
