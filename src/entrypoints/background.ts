// SPDX-License-Identifier: GPL-3.0-or-later

import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { handlers, refresh } from "../background/mailbox";
import { POLL_MINUTES } from "../shared/config";
import { serve } from "../shared/rpc";

export default defineBackground(() => {
  serve(handlers);

  const poll = () => void refresh().catch(() => {});
  browser.runtime.onInstalled.addListener(poll);
  browser.runtime.onStartup.addListener(poll);
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === "poll") poll();
  });
  // Creating an alarm that exists resets its timer, so only create it once.
  void browser.alarms.get("poll").then((alarm) => {
    if (!alarm) void browser.alarms.create("poll", { periodInMinutes: POLL_MINUTES });
  });

  browser.notifications.onClicked.addListener((id) => {
    void browser.notifications.clear(id);
    // Opening the popup from here is allowed only in some browsers.
    void Promise.resolve()
      .then(() => browser.action?.openPopup?.())
      .catch(() => {});
  });
});
