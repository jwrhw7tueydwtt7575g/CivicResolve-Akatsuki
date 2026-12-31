import * as Location from "expo-location";
import type { Locate } from "@civic/design/useMap";
export const locate: Locate = async (high) => {
  if (!(await Location.requestForegroundPermissionsAsync()).granted)
    throw { code: 1 };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Location.getCurrentPositionAsync({
        accuracy: high ? Location.Accuracy.High : Location.Accuracy.Balanced,
      }).then((p) => p.coords),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject({ code: 3 }), 8000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};
