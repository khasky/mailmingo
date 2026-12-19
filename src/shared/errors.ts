// SPDX-License-Identifier: GPL-3.0-or-later

import { t } from "./i18n";

/** The stored session of an account is gone: the user has to sign in again. */
export class AuthRequiredError extends Error {
  constructor(message = t("errorAuthRequired")) {
    super(message);
    this.name = "AuthRequiredError";
  }
}
