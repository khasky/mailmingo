// SPDX-License-Identifier: GPL-3.0-or-later

// Endpoints are overridable at build time so the smoke test can point the
// extension at a local mock server.
const env = import.meta.env;

export const GMAIL_API: string = env.WXT_GMAIL_API || "https://gmail.googleapis.com/gmail/v1/users/me";
export const GOOGLE_AUTH_URL: string = env.WXT_GOOGLE_AUTH_URL || "https://accounts.google.com/o/oauth2/v2/auth";
export const MICROSOFT_AUTH_URL: string = env.WXT_MICROSOFT_AUTH_URL || "https://login.microsoftonline.com/common/oauth2/v2.0/authorize";
export const GRAPH_API: string = env.WXT_GRAPH_API || "https://graph.microsoft.com/v1.0";
export const PROTON_API: string = env.WXT_PROTON_API || "https://mail.proton.me/api";
export const DEFAULT_GOOGLE_CLIENT_ID: string = env.WXT_GOOGLE_CLIENT_ID || "";
export const DEFAULT_MICROSOFT_CLIENT_ID: string = env.WXT_MICROSOFT_CLIENT_ID || "";

export const INBOX_PAGE_SIZE = 20;
export const POLL_MINUTES = 1;
