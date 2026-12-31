const { ipcMain, safeStorage, app } = require("electron");
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
module.exports = function setup(window, origin) {
  const file = path.join(app.getPath("userData"), "offline.sqlite");
  const prevUmask = process.umask(0o077);
  let db;
  try {
    db = new DatabaseSync(file);
    try {
      fs.chmodSync(file, 0o600);
    } catch {
      /* best effort on non-POSIX filesystems */
    }
  } finally {
    process.umask(prevUmask);
  }
  db.exec(
    "PRAGMA secure_delete = ON; CREATE TABLE IF NOT EXISTS cache(scope TEXT PRIMARY KEY, blob BLOB NOT NULL)",
  );
  app.on("will-quit", () => {
    try {
      db.close();
    } catch {
      /* already closed */
    }
  });
  ipcMain.handle("vault", (event, account, value) => {
    if (
      event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame ||
      event.senderFrame.url !== origin ||
      typeof account !== "string" ||
      !/^[-a-zA-Z0-9_]{1,64}$/.test(account)
    )
      throw Error("Scope");
    const id = createHash("sha256").update(account).digest("hex");
    if (value === null) {
      db.prepare("DELETE FROM cache WHERE scope=?").run(id);
      return;
    }
    if (
      !safeStorage.isEncryptionAvailable() ||
      (process.platform === "linux" &&
        ["basic_text", "unknown"].includes(
          safeStorage.getSelectedStorageBackend(),
        ))
    )
      throw Error("No secure storage");
    if (value === undefined) {
      const row = db.prepare("SELECT blob FROM cache WHERE scope=?").get(id);
      if (!row) return null;
      const stored = JSON.parse(
        safeStorage.decryptString(Buffer.from(row.blob)),
      );
      if (stored.id !== id) throw Error("Wrong account");
      return stored.value;
    }
    if (typeof value !== "string" || value.length > 12000000)
      throw Error("Size");
    db.prepare("INSERT OR REPLACE INTO cache VALUES(?,?)").run(
      id,
      safeStorage.encryptString(JSON.stringify({ id, value })),
    );
  });
};
