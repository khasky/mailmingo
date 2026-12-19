// SPDX-License-Identifier: GPL-3.0-or-later

/** The stored session of an account is gone: the user has to sign in again. */
export class AuthRequiredError extends Error {
  constructor(message = "Sign in again to keep using this account.") {
    super(message);
    this.name = "AuthRequiredError";
  }
}
