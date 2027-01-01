// An Electron process without Eden, for tests that prepare Chromium's data.
require("electron").app.on("window-all-closed", () => {});
