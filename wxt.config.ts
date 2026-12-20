// SPDX-License-Identifier: GPL-3.0-or-later

import preact from "@preact/preset-vite";
import { defineConfig } from "wxt";

// Public half of the key pair that pins the Chromium extension ID
// (eaknhkfmeheceiemlggiilgbocimjjmb), so the OAuth redirect URL stays the same
// wherever the unpacked folder lives. A store package leaves it out: the Chrome
// Web Store and Edge Add-ons assign their own ID and refuse a manifest that carries a key.
const CHROMIUM_KEY =
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAo43PQI3Hw7JB7h9uQNcT0eAdAC2Lwki0HJllHFX8LWdrqNEwej6vQhSIm+DNPGI6z6BJGaJhNn6SGpu2Y5SpaMaTQ9S/gg1fij4DTpcxwh9Bo2MzrLdhRvjt65HnjScCEqoH7wYDC8Q8BuuBGgVQ125gh0q4mED3ZfEzyrsXj+S/33/PRQnLGBJPTnUfVrQZgl5hRmGpzd8oHnqO/aqUVpD1GBnN5NPZzdp8S8MJAtRorrTw9al156vx005mUBkjDKQrU6/1jpSL/uQXNxdDeGciqWg3qcMij7eRJwac7qcHSWmxmMCYgHnOyGogJUVVXRtkgGZCc/wbaQgQrMal/wIDAQAB";

const ICONS = { 16: "icons/icon-16.png", 32: "icons/icon-32.png", 48: "icons/icon-48.png", 128: "icons/icon-128.png" };

// The smoke test points the providers at a local mock server.
const extraHosts = (process.env.WXT_EXTRA_HOSTS ?? "").split(",").filter(Boolean);

export default defineConfig({
  srcDir: "src",
  vite: () => ({
    plugins: [preact() as never],
    // The English dictionary behind `t()` is a fallback for Vitest only (src/shared/i18n.ts).
    define: { __MM_I18N_FALLBACK__: JSON.stringify(false) },
  }),
  manifest: ({ browser, mode }) => ({
    default_locale: "en",
    name: "__MSG_extName__",
    description: "__MSG_extDescription__",
    permissions: ["storage", "alarms", "notifications", "identity"],
    host_permissions: ["https://gmail.googleapis.com/*", "https://graph.microsoft.com/*", "https://mail.proton.me/api/*", ...extraHosts],
    action: { default_title: "__MSG_extName__", default_icon: ICONS },
    icons: ICONS,
    ...(browser === "firefox"
      ? {
          browser_specific_settings: {
            gecko: {
              id: "mailmingo@khasky.github.io",
              // The first desktop version that reads data_collection_permissions.
              strict_min_version: "140.0",
              // What leaves the device, and only to the mail provider of the account in use:
              // the sign-in to that provider, and the mail read and sent through it.
              data_collection_permissions: { required: ["authenticationInfo", "personalCommunications"] },
            },
          },
        }
      : mode === "store"
        ? {}
        : { key: CHROMIUM_KEY }),
  }),
  // {{modeSuffix}} is empty for a production build and "-store" for the store packages.
  zip: { artifactTemplate: "{{name}}-{{version}}-{{browser}}{{modeSuffix}}.zip" },
});
