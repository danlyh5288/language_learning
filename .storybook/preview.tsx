import type { Decorator, Preview } from "@storybook/react-vite";
import {
  StoryStoreProvider,
  storyLocale,
  type StoryAppState,
} from "../src/stories/StoryStoreProvider";
import "../src/styles.css";

const withAppStore: Decorator = (Story, { globals, parameters, id }) => {
  const locale = storyLocale(globals);
  const appState: StoryAppState = parameters.appState ?? {};
  return (
    <StoryStoreProvider key={`${id}:${locale}`} locale={locale} appState={appState}>
      <Story />
    </StoryStoreProvider>
  );
};

const preview: Preview = {
  decorators: [withAppStore],
  globalTypes: {
    locale: {
      description: "Interface language",
      toolbar: {
        title: "Locale",
        icon: "globe",
        dynamicTitle: true,
        items: [
          { value: "en", title: "English" },
          { value: "zh", title: "中文" },
        ],
      },
    },
  },
  initialGlobals: { locale: "en" },
  parameters: {
    layout: "padded",
    controls: { expanded: true },
  },
};

export default preview;
