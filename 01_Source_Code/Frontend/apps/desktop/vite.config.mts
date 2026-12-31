import tailwindcss from "@tailwindcss/vite";
import { loadEnv } from "vite";
import { tileOrigin } from "../../packages/design/tileOrigin.mjs";
export default ({ mode }: { mode: string }) => {
  const env = {
    ...loadEnv(mode, "../..", "MAP_TILE_"),
    ...loadEnv(mode, ".", "VITE_MAP_TILE_"),
  };
  const get = (key: string) =>
    env["VITE_MAP_TILE_" + key] ?? env["MAP_TILE_" + key] ?? "";
  const origin = tileOrigin(get("URL"));
  return {
    plugins: [
      tailwindcss(),
      {
        name: "tile-csp",
        transformIndexHtml(html: string) {
          return html.replace(
            "data:; object-src",
            "data:" + (origin ? " " + origin : "") + "; object-src",
          );
        },
      },
    ],
    define: {
      __MAP_TILES__: JSON.stringify({
        url: origin ? get("URL") : "",
        attribution: get("ATTRIBUTION"),
        maxZoom: Number(get("MAX_ZOOM")) || 18,
      }),
    },
    esbuild: { jsx: "automatic" },
  };
};
