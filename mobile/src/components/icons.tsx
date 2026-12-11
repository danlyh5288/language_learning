import type { ReactNode } from "react";
import Svg, { Circle, Line, Path, Polygon, Polyline, Rect } from "react-native-svg";

export type IconProps = { size?: number; color?: string; fill?: string };

const stroke = {
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  strokeWidth: 2,
};
const makeIcon =
  (render: (p: { stroke: string; fill: string } & typeof stroke) => ReactNode) =>
  ({ size = 24, color = "currentColor", fill = "none" }: IconProps) => (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {render({ stroke: color, fill, ...stroke })}
    </Svg>
  );

export const AlertCircle = makeIcon((p) => (
  <>
    <Circle cx="12" cy="12" r="10" {...p} />
    <Line x1="12" y1="8" x2="12" y2="12" {...p} />
    <Line x1="12" y1="16" x2="12.01" y2="16" {...p} />
  </>
));
export const Check = makeIcon((p) => <Path d="M20 6 9 17l-5-5" {...p} />);
export const Cloud = makeIcon((p) => (
  <Path d="M17.5 19H8a6 6 0 1 1 5.5-8.4A4.5 4.5 0 1 1 17.5 19Z" {...p} />
));
export const ChevronLeft = makeIcon((p) => <Polyline points="15 18 9 12 15 6" {...p} />);
export const ListMusic = makeIcon((p) => (
  <>
    <Line x1="8" y1="6" x2="21" y2="6" {...p} />
    <Line x1="8" y1="12" x2="17" y2="12" {...p} />
    <Line x1="8" y1="18" x2="14" y2="18" {...p} />
    <Circle cx="3.5" cy="6" r="1.5" {...p} />
    <Circle cx="3.5" cy="12" r="1.5" {...p} />
    <Circle cx="3.5" cy="18" r="1.5" {...p} />
  </>
));
export const LogIn = makeIcon((p) => (
  <>
    <Path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" {...p} />
    <Polyline points="10 17 15 12 10 7" {...p} />
    <Line x1="15" y1="12" x2="3" y2="12" {...p} />
  </>
));
export const LogOut = makeIcon((p) => (
  <>
    <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" {...p} />
    <Polyline points="16 17 21 12 16 7" {...p} />
    <Line x1="21" y1="12" x2="9" y2="12" {...p} />
  </>
));
export const Mic = makeIcon((p) => (
  <>
    <Rect x="9" y="2" width="6" height="12" rx="3" {...p} />
    <Path d="M5 10a7 7 0 0 0 14 0" {...p} />
    <Line x1="12" y1="17" x2="12" y2="22" {...p} />
    <Line x1="8" y1="22" x2="16" y2="22" {...p} />
  </>
));
export const Play = makeIcon((p) => <Polygon points="8 5 19 12 8 19 8 5" {...p} />);
export const Plus = makeIcon((p) => (
  <>
    <Line x1="12" y1="5" x2="12" y2="19" {...p} />
    <Line x1="5" y1="12" x2="19" y2="12" {...p} />
  </>
));
export const RotateCcw = makeIcon((p) => (
  <>
    <Path d="M3 12a9 9 0 1 0 3-6.7" {...p} />
    <Polyline points="3 4 3 10 9 10" {...p} />
  </>
));
export const RefreshCw = makeIcon((p) => (
  <>
    <Polyline points="23 4 23 10 17 10" {...p} />
    <Polyline points="1 20 1 14 7 14" {...p} />
    <Path d="M3.5 9a9 9 0 0 1 14.9-3.4L23 10" {...p} />
    <Path d="M20.5 15a9 9 0 0 1-14.9 3.4L1 14" {...p} />
  </>
));
export const Search = makeIcon((p) => (
  <>
    <Circle cx="11" cy="11" r="8" {...p} />
    <Line x1="21" y1="21" x2="16.65" y2="16.65" {...p} />
  </>
));
export const Square = makeIcon((p) => <Rect x="6" y="6" width="12" height="12" rx="1" {...p} />);
export const Tag = makeIcon((p) => (
  <>
    <Path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V4h9l8.6 8.6a2 2 0 0 1 0 2.8Z" {...p} />
    <Circle cx="7.5" cy="7.5" r="1.5" {...p} />
  </>
));
export const Trash2 = makeIcon((p) => (
  <>
    <Path d="M3 6h18" {...p} />
    <Path d="M8 6V4h8v2" {...p} />
    <Path d="M6 6l1 15h10l1-15" {...p} />
    <Line x1="10" y1="11" x2="10" y2="17" {...p} />
    <Line x1="14" y1="11" x2="14" y2="17" {...p} />
  </>
));
export const UserRound = makeIcon((p) => (
  <>
    <Circle cx="12" cy="8" r="5" {...p} />
    <Path d="M20 21a8 8 0 0 0-16 0" {...p} />
  </>
));
export const X = makeIcon((p) => (
  <>
    <Line x1="18" y1="6" x2="6" y2="18" {...p} />
    <Line x1="6" y1="6" x2="18" y2="18" {...p} />
  </>
));
