import { ListMusic, Tag } from "lucide-react";
import appLogo from "../../assets/app-logo.svg";
import { type CloudSyncStatus, type TagRecord, UNTAGGED_FILTER_ID } from "../../shared/types";
import { isElectronRuntime } from "../api";
import type { AuthMode, CloudAction } from "../hooks/useCloudSync";
import type { I18nMessages, Locale } from "../i18n";
import { AccountMenu } from "./AccountMenu";
import { FilterButton } from "./FilterButton";

type SidebarProps = {
  i18n: I18nMessages;
  locale: Locale;
  totalWordCount: number;
  untaggedCount: number;
  tags: TagRecord[];
  activeTagId: string | null;
  cloudStatus: CloudSyncStatus | null;
  isCloudBusy: boolean;
  cloudMessage: string | null;
  cloudError: string | null;
  onSelectTag: (tagId: string | null) => void;
  onLocaleChange: (locale: Locale) => void;
  onOpenAuth: (mode: AuthMode) => void;
  onOpenMonitor: () => void;
  onCloudAction: (action: CloudAction) => void;
};

export function Sidebar({
  i18n,
  locale,
  totalWordCount,
  untaggedCount,
  tags,
  activeTagId,
  cloudStatus,
  isCloudBusy,
  cloudMessage,
  cloudError,
  onSelectTag,
  onLocaleChange,
  onOpenAuth,
  onOpenMonitor,
  onCloudAction,
}: SidebarProps) {
  return (
    <aside className="sidebar" aria-label={i18n.sidebar.tags}>
      <div className="brand">
        <div className="brand-mark">
          <img src={appLogo} alt="" aria-hidden="true" />
        </div>
        <div>
          <h1>{i18n.app.name}</h1>
          <p>
            {cloudStatus?.isEnabled
              ? i18n.app.cloudMode
              : isElectronRuntime
                ? i18n.app.localMode
                : i18n.app.browserPreview}
          </p>
        </div>
      </div>

      <nav className="tag-nav">
        <FilterButton
          active={activeTagId === null}
          icon={<ListMusic size={16} />}
          label={i18n.sidebar.all}
          count={totalWordCount}
          onClick={() => onSelectTag(null)}
        />
        <FilterButton
          active={activeTagId === UNTAGGED_FILTER_ID}
          icon={<Tag size={16} />}
          label={i18n.sidebar.untagged}
          count={untaggedCount}
          onClick={() => onSelectTag(UNTAGGED_FILTER_ID)}
        />
      </nav>

      <div className="tag-section">
        <div className="section-label">{i18n.sidebar.tags}</div>
        {tags.length === 0 ? (
          <div className="muted-row">{i18n.sidebar.noTags}</div>
        ) : (
          tags.map((tag) => (
            <FilterButton
              key={tag.id}
              className="tag-filter"
              active={activeTagId === tag.id}
              icon={<span className="tag-dot" style={{ backgroundColor: tag.color }} />}
              label={tag.name}
              count={tag.wordCount}
              onClick={() => onSelectTag(tag.id)}
            />
          ))
        )}
      </div>

      <AccountMenu
        i18n={i18n}
        locale={locale}
        status={cloudStatus}
        busy={isCloudBusy}
        message={cloudMessage}
        error={cloudError}
        onLocaleChange={onLocaleChange}
        onOpenAuth={onOpenAuth}
        onOpenMonitor={onOpenMonitor}
        onAction={onCloudAction}
      />
    </aside>
  );
}
