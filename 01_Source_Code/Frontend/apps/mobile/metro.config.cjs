const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

// Only these public build settings may reach the bundle.
for (const key of [
  "MAP_TILE_URL",
  "MAP_TILE_ATTRIBUTION",
  "MAP_TILE_MAX_ZOOM",
]) {
  if (process.env[key]) process.env["EXPO_PUBLIC_" + key] ??= process.env[key];
}
const config = getDefaultConfig(__dirname);
const shim = path.resolve(__dirname, "shims/query-string-cjs.js");
const origResolve = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    moduleName === "query-string" &&
    path.resolve(context.originModulePath) !== shim
  ) {
    return { filePath: shim, type: "sourceFile" };
  }
  return (origResolve || context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
