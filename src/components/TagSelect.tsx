import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import type { TagRecord } from "../../shared/types";
import type { I18nMessages } from "../i18n";

const UNTAGGED_SELECT_VALUE = "__untagged__";

type TagSelectProps = {
  i18n: I18nMessages;
  value: string | null;
  tags: TagRecord[];
  onChange: (tagId: string | null) => void;
};

export function TagSelect({ i18n, value, tags, onChange }: TagSelectProps) {
  return (
    <Select.Root
      value={value ?? UNTAGGED_SELECT_VALUE}
      onValueChange={(nextValue) =>
        onChange(nextValue === UNTAGGED_SELECT_VALUE ? null : nextValue)
      }
    >
      <Select.Trigger className="tag-select-trigger" aria-label={i18n.detail.tagLabel}>
        <Select.Value />
        <Select.Icon className="tag-select-chevron" asChild>
          <ChevronDown size={16} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className="tag-select-content" position="popper" sideOffset={4}>
          <Select.Viewport className="tag-select-viewport">
            {[{ id: UNTAGGED_SELECT_VALUE, name: i18n.detail.untaggedOption }, ...tags].map(
              (option) => (
                <Select.Item className="tag-select-item" key={option.id} value={option.id}>
                  <Select.ItemText>{option.name}</Select.ItemText>
                  <Select.ItemIndicator className="tag-select-indicator">
                    <Check size={14} />
                  </Select.ItemIndicator>
                </Select.Item>
              ),
            )}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
