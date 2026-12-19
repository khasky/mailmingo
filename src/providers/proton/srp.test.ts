// SPDX-License-Identifier: GPL-3.0-or-later

import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import { BCRYPT, MODULUS, SIGNED_MODULUS } from "../../../test/srp-vectors.mjs";
import { base64ToBytes } from "../../shared/mime";
import { bcryptHash, decodeModulus, fromLittleEndian, modPow, toLittleEndian } from "./srp";

describe("srp building blocks", () => {
  it("matches go-srp's bcrypt vectors", async () => {
    for (const [salt, hash] of BCRYPT) {
      expect(await bcryptHash("test!!!", Uint8Array.from(bcrypt.decodeBase64(salt as string, 16)))).toBe(hash);
    }
  });

  it("accepts a modulus signed by Proton and returns its bytes", async () => {
    expect(await decodeModulus(SIGNED_MODULUS)).toEqual(base64ToBytes(MODULUS));
  });

  it("rejects a modulus whose text was changed", async () => {
    const tampered = SIGNED_MODULUS.replace(MODULUS, `A${MODULUS.slice(1)}`);
    expect(tampered).not.toBe(SIGNED_MODULUS);
    await expect(decodeModulus(tampered)).rejects.toThrow();
  });

  it("converts little-endian integers both ways", () => {
    expect(fromLittleEndian(Uint8Array.of(0x01, 0x02))).toBe(0x0201n);
    expect(toLittleEndian(0x0201n, 4)).toEqual(Uint8Array.of(0x01, 0x02, 0, 0));
    const big = 2n ** 2047n + 12345n;
    expect(fromLittleEndian(toLittleEndian(big))).toBe(big);
  });

  it("computes modular powers", () => {
    expect(modPow(4n, 13n, 497n)).toBe(445n);
    expect(modPow(2n, 0n, 7n)).toBe(1n);
  });
});
