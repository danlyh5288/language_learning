import { ESTIMATED_WORD_ROW_HEIGHT } from "../hooks/useWordListVirtualizer";

export const TEST_WORD_LIST_VIEWPORT_HEIGHT = 600;
export const TEST_WORD_ROW_HEIGHT = ESTIMATED_WORD_ROW_HEIGHT;

const WORD_LIST_SCROLL_SELECTOR = ".word-list";
const WORD_LIST_ROW_SELECTOR = ".word-list [data-index]";

type LayoutHeightProperty = "clientHeight" | "offsetHeight";

function findInheritedGetter(property: LayoutHeightProperty) {
  for (
    let prototype: object | null = HTMLElement.prototype;
    prototype;
    prototype = Object.getPrototypeOf(prototype)
  ) {
    const descriptor = Object.getOwnPropertyDescriptor(prototype, property);
    if (descriptor?.get) return descriptor.get;
  }
  return null;
}

function fixHeightForSelector(property: LayoutHeightProperty, selector: string, height: number) {
  const inheritedGetter = findInheritedGetter(property);
  Object.defineProperty(HTMLElement.prototype, property, {
    configurable: true,
    get(this: HTMLElement) {
      if (this.matches(selector)) return height;
      return inheritedGetter ? (inheritedGetter.call(this) as number) : 0;
    },
  });
}

function scrollLikeBrowser(this: HTMLElement, options?: ScrollToOptions | number, y?: number) {
  const top = typeof options === "number" ? y : options?.top;
  if (top === undefined || top === this.scrollTop) return;
  this.scrollTop = top;
  queueMicrotask(() => this.dispatchEvent(new Event("scroll")));
}

export function installWordListLayout() {
  fixHeightForSelector("clientHeight", WORD_LIST_SCROLL_SELECTOR, TEST_WORD_LIST_VIEWPORT_HEIGHT);
  fixHeightForSelector("offsetHeight", WORD_LIST_ROW_SELECTOR, TEST_WORD_ROW_HEIGHT);
  Object.defineProperty(HTMLElement.prototype, "scrollTo", {
    configurable: true,
    writable: true,
    value: scrollLikeBrowser,
  });
}
