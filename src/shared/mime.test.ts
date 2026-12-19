// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { base64ToBytes, buildRfc822, bytesToBase64, decodeEntities, decodeMimeWords, decodeText, formatAddress, makeSnippet, parseAddressList, toBase64Url, utf8 } from "./mime";

/** Splits a built message into its header lines and decoded body. */
function parse(raw: string) {
  const [head = "", body = ""] = raw.split("\r\n\r\n");
  return { headers: head.split("\r\n"), body: decodeText(base64ToBytes(body)) };
}

describe("base64", () => {
  it("round-trips bytes, including a large buffer", () => {
    const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => i % 256);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });

  it("reads the URL-safe alphabet", () => {
    const bytes = Uint8Array.of(0xfb, 0xff, 0xfe);
    expect(toBase64Url(bytes)).toBe("-__-");
    expect(base64ToBytes("-__-")).toEqual(bytes);
  });
});

describe("decodeMimeWords", () => {
  it("decodes base64 and quoted-printable words", () => {
    expect(decodeMimeWords("=?UTF-8?B?0J/RgNC40LLQtdGC?=")).toBe("Привет");
    expect(decodeMimeWords("=?iso-8859-1?Q?caf=E9_au_lait?=")).toBe("café au lait");
  });

  it("joins adjacent words and leaves plain text alone", () => {
    expect(decodeMimeWords("Re: =?UTF-8?B?0J/RgNC4?= =?UTF-8?B?0LLQtdGC?= ok")).toBe("Re: Привет ok");
  });
});

describe("parseAddressList", () => {
  it("handles names, quotes with commas, encoded names and bare addresses", () => {
    expect(parseAddressList('"Doe, Jane" <jane@example.com>, bob@example.com, =?UTF-8?B?0JDQu9C40YHQsA==?= <alice@example.com>')).toEqual([
      { name: "Doe, Jane", email: "jane@example.com" },
      { name: "", email: "bob@example.com" },
      { name: "Алиса", email: "alice@example.com" },
    ]);
  });

  it("returns nothing for a missing header", () => {
    expect(parseAddressList(undefined)).toEqual([]);
    expect(parseAddressList(" , ")).toEqual([]);
  });
});

describe("buildRfc822", () => {
  const base = { from: { name: "", email: "me@example.com" }, to: [{ name: "Bob", email: "bob@example.com" }], cc: [], subject: "Hi", text: "Hello" };

  it("builds headers and a body that decodes back", () => {
    const text = `Привет, Боб!\n${"long line ".repeat(30)}`;
    const { headers, body } = parse(buildRfc822({ ...base, text }));
    expect(headers).toContain("From: me@example.com");
    expect(headers).toContain('To: "Bob" <bob@example.com>');
    expect(headers).toContain("Subject: Hi");
    expect(body).toBe(text);
  });

  it("encodes a non-ASCII subject in words of legal length", () => {
    const subject = "Отчёт за четвёртый квартал и планы на следующий год";
    const line = parse(buildRfc822({ ...base, subject })).headers.find((entry) => entry.startsWith("Subject: ")) as string;
    const words = line.slice("Subject: ".length).split(" ");
    expect(words.every((word) => word.length <= 75)).toBe(true);
    expect(decodeMimeWords(line.slice("Subject: ".length))).toBe(subject);
  });

  it("threads a reply", () => {
    const { headers } = parse(buildRfc822({ ...base, inReplyTo: "<b@x>", references: "<a@x>" }));
    expect(headers).toContain("In-Reply-To: <b@x>");
    expect(headers).toContain("References: <a@x> <b@x>");
  });

  it("does not let input add headers", () => {
    const { headers } = parse(buildRfc822({ ...base, subject: "Hi\r\nBcc: evil@example.com", to: [{ name: "Bob\nBcc: evil@example.com", email: "bob@example.com>\r\nBcc: evil@example.com" }] }));
    expect(headers.filter((entry) => /^bcc:/i.test(entry))).toEqual([]);
    expect(headers).toHaveLength(6);
  });
});

describe("text helpers", () => {
  it("formats an address with a non-ASCII name", () => {
    expect(decodeMimeWords(formatAddress({ name: "Алиса", email: "alice@example.com" }))).toBe("Алиса <alice@example.com>");
  });

  it("decodes entities", () => {
    expect(decodeEntities("Tom &amp; Jerry&#39;s &lt;b&gt; &#x1F600; &unknown;")).toBe("Tom & Jerry's <b> 😀 &unknown;");
  });

  it("makes a snippet from HTML", () => {
    expect(makeSnippet("<style>p{color:red}</style><p>Hello&nbsp;<b>world</b></p>\n<p>again</p>", true)).toBe("Hello world again");
    expect(makeSnippet("a".repeat(500), false)).toHaveLength(140);
    expect(utf8("é")).toHaveLength(2);
  });
});
