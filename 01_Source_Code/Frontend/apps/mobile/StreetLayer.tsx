import { memo } from "react";
import { G, Path, Circle, Line, Text } from "react-native-svg";
import { type MapWindow, type Locale } from "@civic/design";
import { useStreets } from "@civic/design/useMap";
import { mercatorY, projectPath } from "@civic/design/mapTiles";
export const StreetLayer = memo(function StreetLayer({
  frame,
  lang,
  mercator = false,
  towns = false,
  px = 340,
}: {
  frame: MapWindow;
  lang: Locale;
  mercator?: boolean;
  towns?: boolean;
  px?: number;
}) {
  const streets = useStreets();
  if (!streets) return null;
  const { strokes, labels, scale } = streets.streetScene(
    frame,
    lang,
    towns,
    px,
  );
  const yMap = mercator ? mercatorY : (y: number) => y;
  return (
    <G pointerEvents="none">
      <G scale={0.01} strokeLinejoin="round" strokeLinecap="round">
        {strokes.map(({ layer, color, width, d }) => (
          <Path
            key={layer + color}
            d={mercator ? projectPath(d, 100) : d}
            fill={width ? "none" : color}
            stroke={width ? color : "none"}
            strokeWidth={width}
            strokeDasharray={
              layer === "rail" ? [scale * 400, scale * 210] : undefined
            }
          />
        ))}
      </G>
      {labels.map(({ label, x, y, tx, ty, rank }) => (
        <G key={label}>
          {!rank && (
            <Line
              x1={x}
              y1={yMap(y)}
              x2={tx}
              y2={yMap(ty)}
              stroke="#456160"
              strokeWidth={scale}
            />
          )}
          <Circle
            cx={x}
            cy={yMap(y)}
            r={scale * (rank ? 2 : 3.4)}
            fill={rank === 3 ? "#a54434" : "#164341"}
            stroke="white"
            strokeWidth={scale}
          />
          {[true, false].map((outline) => (
            <Text
              key={String(outline)}
              x={tx}
              y={yMap(ty) + 4 * scale}
              fill="#172e34"
              stroke={outline ? "#fffef9" : "none"}
              strokeWidth={3 * scale}
              fontSize={(rank ? 10.5 : 12) * scale}
              fontWeight={rank ? "500" : "700"}
              textAnchor="middle"
            >
              {label}
            </Text>
          ))}
        </G>
      ))}
    </G>
  );
});
