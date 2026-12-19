// SPDX-License-Identifier: GPL-3.0-or-later

import type { Address } from "./types";

const encoder = new TextEncoder();

export function utf8(text: string): Uint8Array<ArrayBuffer> {
  return encoder.encode(text);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Decodes standard and URL-safe base64. */
export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64.replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function toBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Decodes bytes in the given charset, falling back to UTF-8 for a label the platform does not know. */
export function decodeText(bytes: Uint8Array, charset = "utf-8"): string {
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

/** Decodes RFC 2047 encoded words (`=?UTF-8?B?...?=`) in a header value. */
export function decodeMimeWords(value: string): string {
  return value.replace(/(\?=)\s+(=\?)/g, "$1$2").replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (whole, charset: string, kind: string, data: string) => {
    try {
      if (kind.toLowerCase() === "b") return decodeText(base64ToBytes(data), charset);
      const binary = data.replace(/_/g, " ").replace(/=([0-9a-fA-F]{2})/g, (_m, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
      return decodeText(
        Uint8Array.from(binary, (ch) => ch.charCodeAt(0)),
        charset,
      );
    } catch {
      return whole;
    }
  });
}

/** Parses an address-list header such as `"Doe, Jane" <jane@example.com>, bob@example.com`. */
export function parseAddressList(header: string | undefined): Address[] {
  if (!header) return [];
  const parts: string[] = [];
  let current = "";
  let quoted = false;
  let angle = false;
  for (const ch of header) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "<") angle = true;
    else if (!quoted && ch === ">") angle = false;
    if (ch === "," && !quoted && !angle) {
      parts.push(current);
      current = "";
    } else current += ch;
  }
  parts.push(current);

  const addresses: Address[] = [];
  for (const part of parts) {
    const text = part.trim();
    if (!text) continue;
    const match = /^(.*)<([^>]*)>$/.exec(text);
    if (match) {
      const name = decodeMimeWords(
        (match[1] ?? "")
          .trim()
          .replace(/^"(.*)"$/, "$1")
          .replace(/\\(.)/g, "$1"),
      );
      addresses.push({ name, email: (match[2] ?? "").trim() });
    } else addresses.push({ name: "", email: text });
  }
  return addresses;
}

/** Removes line breaks, so user input cannot add headers of its own. */
function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function encodeWord(value: string): string {
  if (/^\p{ASCII}*$/u.test(value)) return value;
  // An encoded word is limited to 75 characters, so long text goes out as several.
  const words: string[] = [];
  let chunk = "";
  for (const ch of value) {
    if (utf8(chunk + ch).length > 45) {
      words.push(chunk);
      chunk = "";
    }
    chunk += ch;
  }
  words.push(chunk);
  return words.map((word) => `=?UTF-8?B?${bytesToBase64(utf8(word))}?=`).join(" ");
}

export function formatAddress(address: Address): string {
  const email = oneLine(address.email).replace(/[<>,\s]/g, "");
  const name = oneLine(address.name);
  if (!name) return email;
  const display = /^\p{ASCII}*$/u.test(name) ? `"${name.replace(/(["\\])/g, "\\$1")}"` : encodeWord(name);
  return `${display} <${email}>`;
}

export interface Rfc822Input {
  from: Address;
  to: Address[];
  cc: Address[];
  subject: string;
  text: string;
  inReplyTo?: string | undefined;
  references?: string | undefined;
}

/** Builds a plain-text RFC 5322 message. */
export function buildRfc822(message: Rfc822Input): string {
  const headers = [`From: ${formatAddress(message.from)}`, `To: ${message.to.map(formatAddress).join(", ")}`];
  if (message.cc.length) headers.push(`Cc: ${message.cc.map(formatAddress).join(", ")}`);
  headers.push(`Subject: ${encodeWord(oneLine(message.subject))}`);
  if (message.inReplyTo) {
    const parent = oneLine(message.inReplyTo);
    headers.push(`In-Reply-To: ${parent}`, `References: ${oneLine(`${message.references ?? ""} ${parent}`)}`);
  }
  headers.push("MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64");
  const body = bytesToBase64(utf8(message.text)).replace(/(.{76})/g, "$1\r\n");
  return `${headers.join("\r\n")}\r\n\r\n${body}`;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Decodes the few HTML entities Gmail puts in a snippet. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-z]+);/g, (whole, body: string) => {
    if (body.startsWith("#")) {
      const code = body[1] === "x" || body[1] === "X" ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[body] ?? whole;
  });
}

/** A one-line preview of a plain-text or HTML body. */
export function makeSnippet(body: string, isHtml: boolean, length = 140): string {
  const text = isHtml ? decodeEntities(body.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")) : body;
  return text.replace(/\s+/g, " ").trim().slice(0, length);
}
