const { app, BrowserWindow, session, shell } = require("electron");
const path = require("node:path");
const index = path.join(__dirname, "dist/index.html");
const origin = require("node:url").pathToFileURL(index).href;
app.enableSandbox();
app.whenReady().then(() => {
  const win = new BrowserWindow({
    icon: path.join(__dirname, "build/icon.png"),
    width: 1240,
    height: 820,
    minWidth: 420,
    minHeight: 540,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      nodeIntegration: false,
      sandbox: true,
      contextIsolation: true,
    },
  });
  const trusted = (w) => w === win.webContents && w.getURL() === origin;
  session.defaultSession.setPermissionRequestHandler((w, p, answer, d) =>
    answer(
      trusted(w) &&
        d.isMainFrame &&
        d.requestingUrl === origin &&
        (p === "clipboard-sanitized-write" ||
          p === "geolocation" ||
          (p === "media" &&
            d.mediaTypes?.length === 1 &&
            d.mediaTypes[0] === "audio")),
    ),
  );
  session.defaultSession.setPermissionCheckHandler(
    (w, p, _origin, d) =>
      trusted(w) &&
      d?.isMainFrame !== false &&
      (!d?.requestingUrl || d.requestingUrl === origin) &&
      (p === "clipboard-sanitized-write" ||
        p === "geolocation" ||
        (p === "media" && d?.mediaType === "audio")),
  );
  session.defaultSession.setDevicePermissionHandler(() => false);
  session.defaultSession.on("will-download", (e) => e.preventDefault());
  const openExternal = (raw) => {
    try {
      const target = new URL(raw);
      if (target.protocol !== "https:" || target.username || target.password)
        return false;
      void shell.openExternal(target.href).catch(() => {});
      return true;
    } catch {
      return false;
    }
  };
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    e.preventDefault();
    if (url !== origin) openExternal(url);
  });
  win.webContents.on("will-frame-navigate", (e) => e.preventDefault());
  win.webContents.on("will-redirect", (e) => e.preventDefault());
  win.webContents.on("will-attach-webview", (e) => e.preventDefault());
  require("./vault.cjs")(win, origin);
  win.loadFile(index);
});
app.on("window-all-closed", () => app.quit());
