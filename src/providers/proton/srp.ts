// SPDX-License-Identifier: GPL-3.0-or-later

// Proton's variant of SRP-6a: 2048-bit group, generator 2, little-endian
// integers, and a 2048-bit hash made of four SHA-512 digests. The password is
// stretched with bcrypt first. Mirrors the open-source clients (go-srp,
// hydroxide).
import bcrypt from "bcryptjs";
import * as openpgp from "openpgp";
import { base64ToBytes, bytesToBase64, utf8 } from "../../shared/mime";

const BITS = 2048;
const BYTES = BITS / 8;

/** The key Proton signs every SRP modulus with. */
const MODULUS_PUBLIC_KEY = `-----BEGIN PGP PUBLIC KEY BLOCK-----

xjMEXAHLgxYJKwYBBAHaRw8BAQdAFurWXXwjTemqjD7CXjXVyKf0of7n9Ctm
L8v9enkzggHNEnByb3RvbkBzcnAubW9kdWx1c8J3BBAWCgApBQJcAcuDBgsJ
BwgDAgkQNQWFxOlRjyYEFQgKAgMWAgECGQECGwMCHgEAAPGRAP9sauJsW12U
MnTQUZpsbJb53d0Wv55mZIIiJL2XulpWPQD/V6NglBd96lZKBmInSXX/kXat
Sv+y0io+LR8i2+jV+AbOOARcAcuDEgorBgEEAZdVAQUBAQdAeJHUz1c9+KfE
kSIgcBRE3WuXC4oj5a2/U3oASExGDW4DAQgHwmEEGBYIABMFAlwBy4MJEDUF
hcTpUY8mAhsMAAD/XQD8DxNI6E78meodQI+wLsrKLeHn32iLvUqJbVDhfWSU
WO4BAMcm1u02t4VKw++ttECPt+HUgPUq5pqQWe5Q2cW4TMsE
=Y4Mw
-----END PGP PUBLIC KEY BLOCK-----`;

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function fromLittleEndian(bytes: Uint8Array): bigint {
  let hex = "";
  for (let i = bytes.length - 1; i >= 0; i--) hex += (bytes[i] as number).toString(16).padStart(2, "0");
  return BigInt(`0x${hex || "0"}`);
}

export function toLittleEndian(value: bigint, length = BYTES): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(length);
  let rest = value;
  for (let i = 0; i < length; i++) {
    out[i] = Number(rest & 0xffn);
    rest >>= 8n;
  }
  return out;
}

export function modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  let b = base % modulus;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % modulus;
    b = (b * b) % modulus;
    e >>= 1n;
  }
  return result;
}

/** SHA-512 of `input || 0..3`, concatenated: a 2048-bit digest. */
export async function expandHash(input: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const parts = await Promise.all([0, 1, 2, 3].map(async (i) => new Uint8Array(await crypto.subtle.digest("SHA-512", concat(input, Uint8Array.of(i))))));
  return concat(...parts);
}

/** bcrypt with cost 10 and a raw 16-byte salt, in the `$2y$` form Proton uses. */
export function bcryptHash(password: string, salt: Uint8Array): Promise<string> {
  return bcrypt.hash(password, `$2y$10$${bcrypt.encodeBase64(salt, 16)}`);
}

/** The SRP secret `x` for auth versions 3 and 4, as 256 little-endian bytes. */
export async function hashPassword(password: string, salt: Uint8Array, modulus: Uint8Array): Promise<Uint8Array> {
  const hashed = await bcryptHash(password, concat(salt, utf8("proton")));
  return expandHash(concat(utf8(hashed), modulus));
}

/** The passphrase of the account's private keys, derived from the password and the key salt. */
export async function computeKeyPassword(password: string, keySalt: Uint8Array): Promise<string> {
  return (await bcryptHash(password, keySalt)).slice(29);
}

/** Checks Proton's signature on the modulus and returns its bytes. */
export async function decodeModulus(signedModulus: string): Promise<Uint8Array> {
  const [message, key] = await Promise.all([openpgp.readCleartextMessage({ cleartextMessage: signedModulus }), openpgp.readKey({ armoredKey: MODULUS_PUBLIC_KEY })]);
  const { signatures } = await openpgp.verify({ message, verificationKeys: key });
  const signature = signatures[0];
  if (!signature) throw new Error("The SRP modulus is not signed");
  await signature.verified;
  return base64ToBytes(message.getText());
}

export interface SrpProofs {
  clientEphemeral: string;
  clientProof: string;
  expectedServerProof: string;
}

/**
 * Computes the client side of the exchange. `clientSecret` is random unless a
 * test passes one.
 */
export async function generateProofs(modulusBytes: Uint8Array, hashedPassword: Uint8Array, serverEphemeralBytes: Uint8Array, clientSecret?: bigint): Promise<SrpProofs> {
  const generator = 2n;
  const modulus = fromLittleEndian(modulusBytes);
  const modulusMinusOne = modulus - 1n;
  const hashed = fromLittleEndian(hashedPassword);
  const serverEphemeral = fromLittleEndian(serverEphemeralBytes);

  if (modulus.toString(2).length !== BITS) throw new Error("The SRP modulus has the wrong size");
  const multiplier = fromLittleEndian(await expandHash(concat(toLittleEndian(generator), modulusBytes))) % modulus;
  if (multiplier <= 1n || multiplier >= modulusMinusOne) throw new Error("The SRP multiplier is out of bounds");
  if (serverEphemeral <= 1n || serverEphemeral >= modulusMinusOne) throw new Error("The SRP server ephemeral is out of bounds");

  let secret = clientSecret;
  while (secret === undefined || secret <= BigInt(BITS * 2)) secret = fromLittleEndian(crypto.getRandomValues(new Uint8Array(BYTES))) % modulusMinusOne;

  const clientEphemeral = modPow(generator, secret, modulus);
  const a = toLittleEndian(clientEphemeral);
  const b = toLittleEndian(serverEphemeral);
  const scrambling = fromLittleEndian(await expandHash(concat(a, b)));
  if (scrambling === 0n) throw new Error("The SRP scrambling parameter is zero");

  const subtracted = (((serverEphemeral - ((modPow(generator, hashed, modulus) * multiplier) % modulus)) % modulus) + modulus) % modulus;
  const exponent = (scrambling * hashed + secret) % modulusMinusOne;
  const shared = toLittleEndian(modPow(subtracted, exponent, modulus));

  const clientProof = await expandHash(concat(a, b, shared));
  const serverProof = await expandHash(concat(a, clientProof, shared));
  return { clientEphemeral: bytesToBase64(a), clientProof: bytesToBase64(clientProof), expectedServerProof: bytesToBase64(serverProof) };
}

/** Runs the whole client side for an `/auth/info` reply. */
export async function srpProofs(password: string, info: { Version: number; Modulus: string; ServerEphemeral: string; Salt: string }): Promise<SrpProofs> {
  if (info.Version !== 3 && info.Version !== 4) throw new Error(`Proton auth version ${info.Version} is not supported`);
  const modulus = await decodeModulus(info.Modulus);
  const hashed = await hashPassword(password, base64ToBytes(info.Salt), modulus);
  return generateProofs(modulus, hashed, base64ToBytes(info.ServerEphemeral));
}
