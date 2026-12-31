import * as SQL from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import { getRandomBytes } from "expo-crypto";
import type { Vault } from "@civic/contracts";
async function access(account: string, value?: string | null) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(account)) throw Error("scope");
  const name = "civic-" + account;
  if (value === null) {
    await SecureStore.deleteItemAsync(name);
    await SQL.deleteDatabaseAsync(name + ".db");
    return null;
  }
  let key = await SecureStore.getItemAsync(name);
  if (!key) {
    key = Array.from(getRandomBytes(32), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    await SecureStore.setItemAsync(name, key, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  }
  if (!/^[a-f0-9]{64}$/.test(key)) throw Error("key");
  const db = await SQL.openDatabaseAsync(name + ".db");
  try {
    await db.execAsync("PRAGMA key = \"x'" + key + "'\";");
    if (!(await db.getFirstAsync("PRAGMA cipher_version")))
      throw Error("cipher unavailable");
    await db.execAsync(
      "CREATE TABLE IF NOT EXISTS cache(id INTEGER PRIMARY KEY,value TEXT)",
    );
    if (value !== undefined)
      await db.runAsync("INSERT OR REPLACE INTO cache VALUES(1,?)", value);
    return (
      (
        await db.getFirstAsync<{ value: string }>(
          "SELECT value FROM cache WHERE id=1",
        )
      )?.value ?? null
    );
  } finally {
    await db.closeAsync();
  }
}
export const vault: Vault = {
  load: access,
  write: async (a, v) => {
    await access(a, v);
  },
};
