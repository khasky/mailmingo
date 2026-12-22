// SPDX-License-Identifier: GPL-3.0-or-later

import { useState } from "preact/hooks";
import { errorText } from "./format";

/** Runs one account or settings change at a time; `busy` names it while it runs, `error` says why the last one failed. */
export function useTask() {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const run = async (name: string, task: () => Promise<unknown>): Promise<boolean> => {
    setBusy(name);
    setError("");
    try {
      await task();
      return true;
    } catch (reason) {
      setError(errorText(reason));
      return false;
    } finally {
      setBusy("");
    }
  };

  return { busy, error, run };
}
