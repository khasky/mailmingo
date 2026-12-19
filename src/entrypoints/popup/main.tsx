// SPDX-License-Identifier: GPL-3.0-or-later

import { render } from "preact";
import { App } from "../../ui/App";
import "../../ui/style.css";

render(<App surface="popup" />, document.getElementById("app") as HTMLElement);
