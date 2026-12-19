// SPDX-License-Identifier: GPL-3.0-or-later

import { render } from "preact";
import { App } from "../../ui/App";
import "../../ui/style.css";

// The entry page is static, so its language is set here for screen readers and hyphenation.
document.documentElement.lang = browser.i18n.getUILanguage();

render(<App surface="sidepanel" />, document.getElementById("app") as HTMLElement);
