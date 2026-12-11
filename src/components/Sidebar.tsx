import { ListMusic, Tag } from "lucide-react";
import appLogo from "../../assets/app-logo.svg";
import { UNTAGGED_FILTER_ID } from "../../shared/types";
import { isElectronRuntime } from "../api";
import { selectTotalWordCount, selectUntaggedCount, useAppStore } from "../store";
import { AccountMenu } from "./AccountMenu";
import { FilterButton } from "./FilterButton";

export function Sidebar() {
  const i18n = useAppStore((s) => s.i18n);
  const totalWordCount = useAppStore(selectTotalWordCount);
  const untaggedCount = useAppStore(selectUntaggedCount);
  const tags = useAppStore((s) => s.tags);
  const activeTagId = useAppStore((s) => s.activeTagId);
  const isCloudEnabled = useAppStore((s) => s.cloudStatus?.isEnabled ?? false);
  const setActiveTagId = useAppStore((s) => s.setActiveTagId);

  return (
    <aside className="sidebar" aria-label={i18n.sidebar.tags}>
      <div className="brand">
        <div className="brand-mark">
          <img src={appLogo} alt="" aria-hidden="true" />
        </div>
        <div>
          <h1>{i18n.app.name}</h1>
          <p>
            {isCloudEnabled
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
          onClick={() => setActiveTagId(null)}
        />
        <FilterButton
          active={activeTagId === UNTAGGED_FILTER_ID}
          icon={<Tag size={16} />}
          label={i18n.sidebar.untagged}
          count={untaggedCount}
          onClick={() => setActiveTagId(UNTAGGED_FILTER_ID)}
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
              onClick={() => setActiveTagId(tag.id)}
            />
          ))
        )}
      </div>

      <AccountMenu />
    </aside>
  );
}
