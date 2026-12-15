import type { Decorator } from "@storybook/react-vite";
import type { CSSProperties } from "react";

export function withFrame(style: CSSProperties): Decorator {
  return function FrameDecorator(Story) {
    return (
      <div style={style}>
        <Story />
      </div>
    );
  };
}

export const withPanelFrame = withFrame({ display: "flex", width: 560, height: 720 });
export const withDetailFrame = withFrame({ display: "flex", width: 430, height: 768 });
export const withSidebarFrame = withFrame({ display: "flex", width: 236, height: 720 });
export const withViewportFrame = withFrame({ width: "100vw", height: "100vh" });
