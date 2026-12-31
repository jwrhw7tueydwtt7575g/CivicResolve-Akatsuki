const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("vault", {
  load: (account) => ipcRenderer.invoke("vault", account),
  write: (account, value) => ipcRenderer.invoke("vault", account, value),
});
