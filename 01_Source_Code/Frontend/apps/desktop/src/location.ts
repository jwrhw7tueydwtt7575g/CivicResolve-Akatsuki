import type { Locate } from "@civic/design/useMap";
export const locate: Locate = (high) =>
  new Promise((resolve, reject) =>
    navigator.geolocation
      ? navigator.geolocation.getCurrentPosition(
          (p) => resolve(p.coords),
          reject,
          { timeout: 8000, maximumAge: 0, enableHighAccuracy: high },
        )
      : reject(Error()),
  );
