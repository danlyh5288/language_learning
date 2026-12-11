import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import * as Select from "@radix-ui/react-select";
import {
  Activity,
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  Cloud,
  Languages,
  ListMusic,
  LogIn,
  LogOut,
  Mic,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Square,
  Tag,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import appLogo from "../assets/app-logo.svg";
import { api, isElectronRuntime } from "./api";
import {
  type I18nMessages,
  type Locale,
  messages,
  readStoredLocale,
  writeStoredLocale,
} from "./i18n";
import {
  type AuthState,
  type CloudSyncStatus,
  type MonitorSnapshot,
  type TagRecord,
  UNTAGGED_FILTER_ID,
  type WordInput,
  type WordRecord,
} from "../shared/types";
import {
  createLocalCloudStatus,
  errorCode,
  filterWords,
  formatDuration,
  summarizeHealthStatus,
} from "../shared/vocabulary";

type PendingRecording = { blob: Blob; durationMs: number; url: string };
type AuthMode = "signIn" | "signUp";

const emptyDraft: WordInput = { text: "", tagId: null, toneNote: "" };
const UNTAGGED_SELECT_VALUE = "__untagged__";
const SERVICE_LABELS: Record<string, string> = {
  auth: "Auth",
  firestore: "Firestore",
  storage: "Storage",
  functions: "Functions",
  recordingQueue: "Recording queue",
};

export default function App() {
  const [locale, setLocale] = useState<Locale>(readStoredLocale);
  const i18n = messages[locale];
  const [allWords, setAllWords] = useState<WordRecord[]>([]);
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [query, setQuery] = useState("");
  const [activeTagId, setActiveTagId] = useState<string | null>(null);
  const [selectedWord, setSelectedWord] = useState<WordRecord | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [draft, setDraft] = useState<WordInput>(emptyDraft);
  const [newTagName, setNewTagName] = useState("");
  const [pendingRecording, setPendingRecording] = useState<PendingRecording | null>(null);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [playingWordId, setPlayingWordId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [isCloudBusy, setIsCloudBusy] = useState(false);
  const [cloudMessage, setCloudMessage] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [isMonitorOpen, setIsMonitorOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listAudioRef = useRef<HTMLAudioElement | null>(null);

  const loadCloudStatus = useCallback(
    async (
      opts: { authState?: AuthState; showError?: boolean; assumeCloudEnabled?: boolean } = {},
    ) => {
      if (!api.cloudSync) return;
      try {
        const next = await api.cloudSync.getStatus();
        setCloudStatus(
          !next.user && opts.authState?.user
            ? cloudStatusFromAuthState(opts.authState, next, opts.assumeCloudEnabled)
            : next,
        );
        setCloudError(null);
      } catch (caught) {
        if (opts.authState)
          setCloudStatus((cur) =>
            cloudStatusFromAuthState(opts.authState!, cur, opts.assumeCloudEnabled),
          );
        if (opts.showError) setCloudError(cloudErrorMessage(caught, i18n));
      }
    },
    [i18n],
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const { words: nextWords, tags: nextTags } = await api.vocabulary.load();
      setTags(nextTags);
      setAllWords(nextWords);
      setError(null);
      void loadCloudStatus();
    } catch (caught) {
      setError(errorMessage(caught, i18n));
    } finally {
      setIsLoading(false);
    }
  }, [i18n, loadCloudStatus]);

  useEffect(() => {
    void loadData();
  }, [loadData]);
  useEffect(() => {
    document.title = i18n.app.name;
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
  }, [i18n.app.name, locale]);

  useEffect(() => {
    if (!cloudStatus?.isEnabled || !api.cloudSync?.subscribe) return;
    let unsubscribe: (() => void) | null = null;
    let cancelled = false;
    void api.cloudSync
      .subscribe(() => {
        void loadData();
      })
      .then((fn) => {
        if (cancelled) fn();
        else unsubscribe = fn;
      })
      .catch((caught) => setCloudError(cloudErrorMessage(caught, i18n)));
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [cloudStatus?.isEnabled, cloudStatus?.user?.uid, i18n, loadData]);

  useEffect(() => {
    if (!selectedWord) return;
    const fresh = allWords.find((w) => w.id === selectedWord.id);
    if (!fresh) {
      setSelectedWord(null);
      setDraft(emptyDraft);
      return;
    }
    setSelectedWord(fresh);
  }, [allWords, selectedWord]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (pendingRecording) return setPlaybackUrl(pendingRecording.url);
      if (!selectedWord?.hasRecording) return setPlaybackUrl(null);
      const url = await api.recordings.getPlaybackUrl(selectedWord.id);
      if (!cancelled) setPlaybackUrl(url);
    })().catch((caught) => setError(errorMessage(caught, i18n)));
    return () => {
      cancelled = true;
    };
  }, [
    i18n,
    pendingRecording,
    selectedWord?.hasRecording,
    selectedWord?.id,
    selectedWord?.updatedAt,
  ]);

  useEffect(
    () => () => {
      if (pendingRecording) URL.revokeObjectURL(pendingRecording.url);
      listAudioRef.current?.pause();
    },
    [pendingRecording],
  );

  const words = useMemo(
    () => filterWords(allWords, { query, tagId: activeTagId }),
    [activeTagId, allWords, query],
  );
  const untaggedCount = useMemo(() => allWords.filter((w) => !w.tagId).length, [allWords]);
  const duplicateWord = useMemo(() => {
    const normalized = isSaving ? "" : draft.text.trim();
    return normalized
      ? (allWords.find((w) => w.text === normalized && w.id !== selectedWord?.id) ?? null)
      : null;
  }, [allWords, draft.text, isSaving, selectedWord?.id]);

  const canSave = draft.text.trim().length > 0 && !isSaving;
  const clearPendingRecording = () =>
    setPendingRecording((cur) => {
      if (cur) URL.revokeObjectURL(cur.url);
      return null;
    });
  const resetSelection = () => {
    setSelectedWord(null);
    setIsCreating(false);
    setDraft(emptyDraft);
  };
  const updateDraft = (partial: Partial<WordInput>) => {
    setDraft((cur) => ({ ...cur, ...partial }));
    setMessage(null);
  };

  function openWord(word: WordRecord | null, creating = false) {
    clearPendingRecording();
    setIsCreating(creating);
    setSelectedWord(word);
    setDraft(word ? { text: word.text, tagId: word.tagId, toneNote: word.toneNote } : emptyDraft);
    setMessage(null);
    setError(null);
  }

  async function createTag() {
    const normalized = newTagName.trim();
    if (!normalized) return;
    try {
      const tag = await api.tags.create(normalized);
      setDraft((cur) => ({ ...cur, tagId: tag.id }));
      setNewTagName("");
      await loadData();
    } catch (caught) {
      setError(errorMessage(caught, i18n));
    }
  }

  async function saveDraft() {
    if (!canSave) return;
    setIsSaving(true);
    setError(null);
    setMessage(null);
    try {
      let saved =
        isCreating || !selectedWord
          ? await api.words.create(draft)
          : await api.words.update(selectedWord.id, draft);
      if (pendingRecording) {
        saved = await api.recordings.saveForWord({
          wordId: saved.id,
          audioBuffer: await pendingRecording.blob.arrayBuffer(),
          mimeType: pendingRecording.blob.type || "audio/webm",
          durationMs: pendingRecording.durationMs,
        });
        clearPendingRecording();
      }
      setIsCreating(false);
      setSelectedWord(saved);
      setDraft({ text: saved.text, tagId: saved.tagId, toneNote: saved.toneNote });
      setMessage(i18n.status.saved);
      await loadData();
    } catch (caught) {
      setError(errorMessage(caught, i18n));
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteSelectedWord() {
    if (!selectedWord || !window.confirm(i18n.detail.deleteConfirm(selectedWord.text))) return;
    try {
      await api.words.delete(selectedWord.id);
      clearPendingRecording();
      resetSelection();
      setMessage(i18n.status.deleted);
      await loadData();
    } catch (caught) {
      setError(errorMessage(caught, i18n));
    }
  }

  async function playListRecording(word: WordRecord) {
    if (!word.hasRecording) return;
    try {
      listAudioRef.current?.pause();
      const url = await api.recordings.getPlaybackUrl(word.id);
      if (!url) return;
      const audio = new Audio(url);
      listAudioRef.current = audio;
      setPlayingWordId(word.id);
      audio.addEventListener("ended", () => setPlayingWordId(null), { once: true });
      audio.addEventListener("pause", () => setPlayingWordId(null), { once: true });
      await audio.play();
    } catch (caught) {
      setPlayingWordId(null);
      setError(errorMessage(caught, i18n));
    }
  }

  async function runCloudAction(action: () => Promise<void>) {
    setIsCloudBusy(true);
    setCloudError(null);
    setCloudMessage(null);
    try {
      await action();
    } catch (caught) {
      setCloudError(cloudErrorMessage(caught, i18n));
    } finally {
      setIsCloudBusy(false);
    }
  }

  async function submitAuth(mode: AuthMode, email: string, password: string) {
    if (!api.auth || !email.trim() || password.length < 6) return;
    let authSucceeded = false;
    setIsCloudBusy(true);
    setCloudError(null);
    setCloudMessage(null);
    try {
      const authState = await api.auth[mode]({ email, password });
      authSucceeded = true;
      setCloudStatus((cur) => cloudStatusFromAuthState(authState, cur));
      setAuthMode(null);
      resetSelection();
      setCloudMessage(
        mode === "signIn"
          ? i18n.cloudMessages.signedInEnablingCloud
          : i18n.cloudMessages.signedUpEnablingCloud,
      );
      setIsCloudBusy(false);
      void activateCloudSyncAfterAuth(
        authState,
        mode === "signIn"
          ? i18n.cloudMessages.signedInCloudEnabled
          : i18n.cloudMessages.signedUpCloudEnabled,
      );
    } catch (caught) {
      setCloudError(cloudErrorMessage(caught, i18n));
    } finally {
      if (!authSucceeded) setIsCloudBusy(false);
    }
  }

  async function activateCloudSyncAfterAuth(authState: AuthState, successMessage: string) {
    if (!api.cloudSync || !authState.user) {
      await loadCloudStatus({ authState });
      return loadData();
    }
    setIsCloudBusy(true);
    setCloudError(null);
    try {
      await api.cloudSync.enable();
      setCloudStatus((cur) => cloudStatusFromAuthState(authState, cur, true));
      setCloudMessage(successMessage);
      await loadCloudStatus({ authState, assumeCloudEnabled: true });
      await loadData();
    } catch (caught) {
      const activationError = cloudActivationErrorMessage(caught, i18n);
      setCloudMessage(i18n.cloudMessages.signedInLocalMode);
      await loadCloudStatus({ authState });
      await loadData();
      setCloudError(activationError);
    } finally {
      setIsCloudBusy(false);
    }
  }

  const openAuthModal = (mode: AuthMode) => {
    setAuthMode(mode);
    setCloudError(null);
    setCloudMessage(null);
  };

  return (
    <>
      <main className="app-shell">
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
              count={allWords.length}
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

          <AccountMenu
            i18n={i18n}
            locale={locale}
            status={cloudStatus}
            busy={isCloudBusy}
            message={cloudMessage}
            error={authMode ? null : cloudError}
            onLocaleChange={(next) => {
              setLocale(next);
              writeStoredLocale(next);
            }}
            onOpenAuth={openAuthModal}
            onOpenMonitor={() => setIsMonitorOpen(true)}
            onAction={(action) => {
              if (action === "verify" && api.auth) {
                void runCloudAction(async () => {
                  await api.auth!.sendVerificationEmail();
                  setCloudMessage(i18n.cloudMessages.verificationEmailSent);
                  await loadCloudStatus({ showError: true });
                });
              } else if (action === "signOut" && api.auth) {
                void runCloudAction(async () => {
                  await api.auth!.signOut();
                  resetSelection();
                  setCloudMessage(i18n.cloudMessages.signedOut);
                  await loadData();
                });
              } else if (action === "enable" && api.cloudSync) {
                void runCloudAction(async () => {
                  await api.cloudSync!.enable();
                  resetSelection();
                  setCloudMessage(i18n.cloudMessages.cloudEnabled);
                  await loadData();
                });
              } else if (action === "disable" && api.cloudSync) {
                void runCloudAction(async () => {
                  await api.cloudSync!.disable();
                  resetSelection();
                  setCloudMessage(i18n.cloudMessages.switchedLocal);
                  await loadData();
                });
              } else if (action === "refresh" && api.cloudSync) {
                void runCloudAction(async () => {
                  await api.cloudSync!.refresh();
                  await loadData();
                  setCloudMessage(i18n.cloudMessages.cloudRefreshed);
                });
              }
            }}
          />
        </aside>

        <section className="word-column" aria-label={i18n.list.ariaLabel}>
          <header className="list-header">
            <div className="search-wrap">
              <Search size={17} />
              <input
                aria-label={i18n.list.searchLabel}
                placeholder={i18n.list.searchPlaceholder}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query ? (
                <button
                  className="icon-button compact"
                  type="button"
                  aria-label={i18n.list.clearSearch}
                  onClick={() => setQuery("")}
                >
                  <X size={15} />
                </button>
              ) : null}
            </div>
            <button className="primary-button" type="button" onClick={() => openWord(null, true)}>
              <Plus size={17} />
              {i18n.list.addWord}
            </button>
          </header>

          <div className="list-meta">
            <span>{isLoading ? i18n.list.loading : i18n.list.wordCount(words.length)}</span>
            {activeTagId || query ? (
              <button
                type="button"
                onClick={() => {
                  setActiveTagId(null);
                  setQuery("");
                }}
              >
                {i18n.list.clearFilters}
              </button>
            ) : null}
          </div>

          <div className="word-list">
            {words.length === 0 ? (
              <div className="empty-list">
                <p>{i18n.list.noMatches}</p>
                <button type="button" onClick={() => openWord(null, true)}>
                  {i18n.list.addFirstWord}
                </button>
              </div>
            ) : (
              words.map((word) => (
                <WordRow
                  i18n={i18n}
                  key={word.id}
                  word={word}
                  selected={selectedWord?.id === word.id}
                  playing={playingWordId === word.id}
                  onSelect={() => openWord(word)}
                  onPlay={() => void playListRecording(word)}
                />
              ))
            )}
          </div>
        </section>

        <section className="detail-panel" aria-label={i18n.detail.ariaLabel}>
          <div className="detail-title-row">
            <div>
              <span className="eyebrow">
                {isCreating
                  ? i18n.detail.add
                  : selectedWord
                    ? i18n.detail.edit
                    : i18n.detail.details}
              </span>
              <h2>
                {isCreating
                  ? i18n.detail.newWordTitle
                  : (selectedWord?.text ?? i18n.detail.selectWordTitle)}
              </h2>
            </div>
            {selectedWord ? (
              <button
                className="icon-button danger"
                type="button"
                aria-label={i18n.detail.deleteWord}
                onClick={() => void deleteSelectedWord()}
              >
                <Trash2 size={18} />
              </button>
            ) : null}
          </div>

          {!selectedWord && !isCreating ? (
            <div className="empty-detail">
              <BookOpen size={36} />
              <p>{i18n.detail.empty}</p>
            </div>
          ) : (
            <>
              <label className="field">
                <span>{i18n.detail.wordLabel}</span>
                <input
                  value={draft.text}
                  placeholder={i18n.detail.wordPlaceholder}
                  onChange={(e) => updateDraft({ text: e.target.value })}
                />
              </label>
              {duplicateWord ? (
                <div className="inline-warning">
                  <AlertCircle size={16} />
                  {i18n.detail.duplicateWord(duplicateWord.text)}
                </div>
              ) : null}

              <div className="field-grid">
                <div className="field">
                  <span>{i18n.detail.tagLabel}</span>
                  <TagSelect
                    i18n={i18n}
                    value={draft.tagId}
                    tags={tags}
                    onChange={(tagId) => updateDraft({ tagId })}
                  />
                </div>
                <div className="field">
                  <span>{i18n.detail.newTagLabel}</span>
                  <div className="inline-create">
                    <input
                      value={newTagName}
                      placeholder={i18n.detail.newTagPlaceholder}
                      onChange={(e) => setNewTagName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void createTag();
                        }
                      }}
                    />
                    <button
                      className="icon-button"
                      type="button"
                      aria-label={i18n.detail.createTag}
                      onClick={() => void createTag()}
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                </div>
              </div>

              <label className="field">
                <span>{i18n.detail.toneNoteLabel}</span>
                <textarea
                  value={draft.toneNote}
                  placeholder={i18n.detail.toneNotePlaceholder}
                  rows={5}
                  onChange={(e) => updateDraft({ toneNote: e.target.value })}
                />
              </label>

              <div className="audio-surface">
                <div className="audio-heading">
                  <div>
                    <span>{i18n.detail.pronunciationRecording}</span>
                    <strong>
                      {pendingRecording
                        ? i18n.detail.newRecording(formatDuration(pendingRecording.durationMs))
                        : selectedWord?.hasRecording
                          ? formatDuration(selectedWord.audioDurationMs)
                          : i18n.detail.noRecording}
                    </strong>
                  </div>
                  {pendingRecording ? (
                    <span className="pending-pill">{i18n.detail.pendingSave}</span>
                  ) : null}
                </div>

                {playbackUrl ? (
                  <audio className="audio-player" controls src={playbackUrl} />
                ) : (
                  <div className="audio-placeholder">{i18n.detail.audioPlaceholder}</div>
                )}

                <AudioRecorder
                  i18n={i18n}
                  hasExistingRecording={Boolean(selectedWord?.hasRecording || pendingRecording)}
                  hasPendingRecording={Boolean(pendingRecording)}
                  idleDurationMs={
                    pendingRecording?.durationMs ?? selectedWord?.audioDurationMs ?? null
                  }
                  onDiscard={clearPendingRecording}
                  onPreview={(blob, durationMs) => {
                    clearPendingRecording();
                    setPendingRecording({ blob, durationMs, url: URL.createObjectURL(blob) });
                    setMessage(i18n.status.newRecordingPending);
                  }}
                />
              </div>

              <footer className="detail-actions">
                <div className="status-area" role="status">
                  {error ? <span className="status error">{error}</span> : null}
                  {message && !error ? (
                    <span className="status ok">
                      <Check size={15} />
                      {message}
                    </span>
                  ) : null}
                </div>
                <button
                  className="primary-button save-button"
                  type="button"
                  disabled={!canSave}
                  onClick={() => void saveDraft()}
                >
                  <Save size={17} />
                  {isSaving ? i18n.detail.saving : i18n.detail.save}
                </button>
              </footer>
            </>
          )}
        </section>
      </main>

      {authMode ? (
        <AuthModal
          i18n={i18n}
          mode={authMode}
          busy={isCloudBusy}
          error={cloudError}
          onModeChange={openAuthModal}
          onClose={() => {
            if (!isCloudBusy) {
              setAuthMode(null);
              setCloudError(null);
            }
          }}
          onSubmit={(email, password) => void submitAuth(authMode, email, password)}
        />
      ) : null}

      {isMonitorOpen ? (
        <MonitorModal i18n={i18n} locale={locale} onClose={() => setIsMonitorOpen(false)} />
      ) : null}
    </>
  );
}

function CloudFeedback({ error, message }: { error: string | null; message?: string | null }) {
  return (
    <>
      {error ? (
        <p className="cloud-feedback error" role="alert">
          {error}
        </p>
      ) : null}
      {message && !error ? (
        <p className="cloud-feedback ok" role="status">
          <Check size={14} />
          {message}
        </p>
      ) : null}
    </>
  );
}

function AccountMenu({
  i18n,
  locale,
  status,
  busy,
  message,
  error,
  onLocaleChange,
  onOpenAuth,
  onOpenMonitor,
  onAction,
}: {
  i18n: I18nMessages;
  locale: Locale;
  status: CloudSyncStatus | null;
  busy: boolean;
  message: string | null;
  error: string | null;
  onLocaleChange: (locale: Locale) => void;
  onOpenAuth: (mode: AuthMode) => void;
  onOpenMonitor: () => void;
  onAction: (action: "enable" | "disable" | "verify" | "refresh" | "signOut") => void;
}) {
  const signedIn = Boolean(status?.user);
  const emailVerified = status?.user?.emailVerified ?? false;
  const accountLabel = signedIn
    ? status?.user?.email?.split("@")[0] || status?.user?.email || i18n.account.signedIn
    : i18n.account.signedOutTrigger;
  const statusLabel = status?.isEnabled
    ? status.pendingRecordingUploads > 0
      ? i18n.account.cloudModePendingUploads(status.pendingRecordingUploads)
      : i18n.account.cloudModeSynced
    : signedIn
      ? i18n.account.signedInCloudDisabled
      : i18n.account.localMode;

  return (
    <section className="account-menu-dock" aria-label={i18n.account.ariaLabel}>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button className="account-menu-trigger" type="button">
            <span className="account-avatar" aria-hidden="true">
              <UserRound size={16} />
            </span>
            <span className="account-trigger-copy">
              <strong>{accountLabel}</strong>
              <span>{statusLabel}</span>
            </span>
            <ChevronDown className="account-trigger-chevron" size={16} aria-hidden="true" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="account-menu-content"
            side="top"
            align="start"
            sideOffset={8}
            collisionPadding={16}
          >
            <div className="account-menu-header">
              <span className="account-menu-avatar" aria-hidden="true">
                <UserRound size={17} />
              </span>
              <div>
                <strong>{accountLabel}</strong>
                <span title={status?.user?.email ?? undefined}>
                  {signedIn ? (status?.user?.email ?? i18n.account.signedIn) : statusLabel}
                </span>
              </div>
            </div>
            {signedIn && !emailVerified ? (
              <div className="account-menu-badge">{i18n.account.emailNotVerified}</div>
            ) : null}

            {!signedIn ? (
              <>
                <DropdownMenu.Separator className="account-menu-separator" />
                <DropdownMenu.Item
                  className="account-menu-item"
                  disabled={busy}
                  onSelect={() => onOpenAuth("signIn")}
                >
                  <LogIn size={15} />
                  <span>{i18n.account.signIn}</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="account-menu-item"
                  disabled={busy}
                  onSelect={() => onOpenAuth("signUp")}
                >
                  <Plus size={15} />
                  <span>{i18n.account.signUp}</span>
                </DropdownMenu.Item>
              </>
            ) : null}

            <DropdownMenu.Separator className="account-menu-separator" />
            <DropdownMenu.Label className="account-menu-label">
              <Languages size={14} />
              <span>{i18n.account.language}</span>
            </DropdownMenu.Label>
            <DropdownMenu.RadioGroup
              value={locale}
              onValueChange={(v) => onLocaleChange(v as Locale)}
            >
              {(
                [
                  ["en", i18n.locale.english],
                  ["zh", i18n.locale.chinese],
                ] as const
              ).map(([val, label]) => (
                <DropdownMenu.RadioItem className="account-menu-radio" key={val} value={val}>
                  <span className="account-menu-indicator-slot" aria-hidden="true">
                    <DropdownMenu.ItemIndicator className="account-menu-indicator">
                      <Check size={14} />
                    </DropdownMenu.ItemIndicator>
                  </span>
                  <span>{label}</span>
                </DropdownMenu.RadioItem>
              ))}
            </DropdownMenu.RadioGroup>

            {signedIn ? (
              <>
                <DropdownMenu.Separator className="account-menu-separator" />
                <DropdownMenu.Label className="account-menu-label">
                  <Cloud size={14} />
                  <span>{i18n.account.cloudSync}</span>
                </DropdownMenu.Label>
                <DropdownMenu.Item
                  className="account-menu-item"
                  disabled={busy}
                  onSelect={() => onAction(status?.isEnabled ? "disable" : "enable")}
                >
                  <Cloud size={15} />
                  <span>{status?.isEnabled ? i18n.account.disable : i18n.account.enable}</span>
                </DropdownMenu.Item>
                {!emailVerified ? (
                  <DropdownMenu.Item
                    className="account-menu-item"
                    disabled={busy}
                    onSelect={() => onAction("verify")}
                  >
                    <RefreshCw size={15} />
                    <span>{i18n.account.resendVerification}</span>
                  </DropdownMenu.Item>
                ) : null}
                <DropdownMenu.Item
                  className="account-menu-item"
                  disabled={busy}
                  onSelect={() => onAction("refresh")}
                >
                  <RefreshCw size={15} />
                  <span>{i18n.account.refreshCloudSync}</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="account-menu-item"
                  disabled={busy}
                  onSelect={onOpenMonitor}
                >
                  <Activity size={15} />
                  <span>{i18n.account.diagnostics}</span>
                </DropdownMenu.Item>
                <DropdownMenu.Separator className="account-menu-separator" />
                <DropdownMenu.Item
                  className="account-menu-item danger"
                  disabled={busy}
                  onSelect={() => onAction("signOut")}
                >
                  <LogOut size={15} />
                  <span>{i18n.account.signOutShort}</span>
                </DropdownMenu.Item>
              </>
            ) : null}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <CloudFeedback error={error} message={message} />
    </section>
  );
}

function ModalShell({
  className,
  eyebrow,
  title,
  closeLabel,
  busy,
  onClose,
  children,
}: {
  className: string;
  eyebrow: string;
  title: string;
  closeLabel: string;
  busy: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className={`dialog-content ${className}`}>
          <div className="auth-modal-header">
            <div>
              <span className="eyebrow">{eyebrow}</span>
              <Dialog.Title asChild>
                <h2>{title}</h2>
              </Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                className="icon-button compact"
                type="button"
                aria-label={closeLabel}
                disabled={busy}
              >
                <X size={15} />
              </button>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function MonitorModal({
  i18n,
  locale,
  onClose,
}: {
  i18n: I18nMessages;
  locale: Locale;
  onClose: () => void;
}) {
  const [snapshot, setSnapshot] = useState<MonitorSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (
      unavailableMsg: string,
      action: (monitor: NonNullable<typeof api.monitor>) => Promise<void>,
    ) => {
      if (!api.monitor) return setError(unavailableMsg);
      setBusy(true);
      setError(null);
      setMessage(null);
      try {
        await action(api.monitor);
      } catch (caught) {
        setError(errorMessage(caught, i18n));
      } finally {
        setBusy(false);
      }
    },
    [i18n],
  );

  const refresh = useCallback(
    () =>
      run(i18n.cloudMessages.diagnosticsUnavailable, async (m) => {
        setSnapshot(await m.getSnapshot());
        setMessage(i18n.cloudMessages.diagnosticsRefreshed);
      }),
    [i18n, run],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const overall = snapshot
    ? summarizeHealthStatus(snapshot.checks.map((c) => c.status))
    : "unknown";
  return (
    <ModalShell
      className="monitor-modal"
      eyebrow={i18n.monitor.eyebrow}
      title={i18n.monitor.title}
      closeLabel={i18n.monitor.close}
      busy={busy}
      onClose={onClose}
    >
      <Dialog.Description className="sr-only">{i18n.monitor.empty}</Dialog.Description>
      <div className="monitor-summary">
        <span className={`health-dot ${overall}`} />
        <strong>{i18n.monitor.healthStatus[overall]}</strong>
        <span>
          {snapshot
            ? new Date(snapshot.checkedAt).toLocaleString(locale === "zh" ? "zh-CN" : "en-US")
            : i18n.monitor.notChecked}
        </span>
      </div>
      {snapshot ? (
        <div className="monitor-grid">
          <span>mode</span>
          <strong>{snapshot.mode}</strong>
          <span>platform</span>
          <strong>{snapshot.platform}</strong>
          <span>uid hash</span>
          <strong>{snapshot.uidHash ?? "none"}</strong>
          <span>recordings</span>
          <strong>
            {i18n.monitor.recordingsSummary(
              snapshot.pendingRecordingUploads,
              snapshot.failedRecordingUploads,
            )}
          </strong>
        </div>
      ) : null}
      <div className="monitor-checks">
        {snapshot?.checks.map((c) => (
          <div className="monitor-check-row" key={c.service}>
            <span className={`health-dot ${c.status}`} />
            <div>
              <strong>{SERVICE_LABELS[c.service] ?? c.service}</strong>
              <p>{c.message}</p>
              {c.errorCode ? <code>{c.errorCode}</code> : null}
            </div>
            <span>{c.latencyMs === null ? "n/a" : `${c.latencyMs} ms`}</span>
          </div>
        )) ?? <div className="monitor-empty">{i18n.monitor.empty}</div>}
      </div>
      <CloudFeedback error={error} message={message} />
      <div className="auth-modal-actions">
        <button
          className="secondary-button"
          type="button"
          disabled={busy}
          onClick={() => void refresh()}
        >
          <RefreshCw size={15} />
          {busy ? i18n.monitor.refreshing : i18n.monitor.refresh}
        </button>
        <button
          className="primary-button"
          type="button"
          disabled={busy || !snapshot}
          onClick={() =>
            void run(i18n.cloudMessages.diagnosticsSubmitUnavailable, async (m) => {
              const cur = snapshot ?? (await m.getSnapshot());
              setSnapshot(cur);
              setMessage(
                (await m.submitSnapshot(cur)).accepted
                  ? i18n.cloudMessages.diagnosticsSubmitted
                  : i18n.cloudMessages.diagnosticsSkipped,
              );
            })
          }
        >
          <Cloud size={15} />
          {busy ? i18n.monitor.submitting : i18n.monitor.submit}
        </button>
      </div>
    </ModalShell>
  );
}

function AuthModal({
  i18n,
  mode,
  busy,
  error,
  onModeChange,
  onClose,
  onSubmit,
}: {
  i18n: I18nMessages;
  mode: AuthMode;
  busy: boolean;
  error: string | null;
  onModeChange: (mode: AuthMode) => void;
  onClose: () => void;
  onSubmit: (email: string, password: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const isSignIn = mode === "signIn";
  const canSubmit = email.trim().length > 0 && password.length >= 6 && !busy;
  const title = isSignIn ? i18n.auth.signInTitle : i18n.auth.signUpTitle;

  return (
    <ModalShell
      className="auth-modal"
      eyebrow={i18n.auth.cloudSyncAccount}
      title={title}
      closeLabel={i18n.auth.close}
      busy={busy}
      onClose={onClose}
    >
      <form
        className="auth-modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit) onSubmit(email, password);
        }}
      >
        <label className="field compact-field">
          <span>{i18n.auth.email}</span>
          <input
            aria-label={i18n.auth.emailAria}
            type="email"
            value={email}
            placeholder="learner@example.com"
            autoComplete="email"
            aria-describedby="auth-modal-help"
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="field compact-field">
          <span>{i18n.auth.password}</span>
          <input
            aria-label={i18n.auth.passwordAria}
            type="password"
            value={password}
            placeholder={i18n.auth.passwordPlaceholder}
            autoComplete={isSignIn ? "current-password" : "new-password"}
            aria-describedby="auth-modal-help"
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <Dialog.Description className="cloud-helper" id="auth-modal-help">
          {password.length > 0 && password.length < 6 ? i18n.auth.passwordTooShort : i18n.auth.help}
        </Dialog.Description>
        <CloudFeedback error={error} />
        <div className="auth-modal-actions">
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => onModeChange(isSignIn ? "signUp" : "signIn")}
          >
            {isSignIn ? i18n.auth.switchToSignUp : i18n.auth.switchToSignIn}
          </button>
          <button className="primary-button" type="submit" disabled={!canSubmit}>
            {isSignIn ? <LogIn size={16} /> : <Plus size={16} />}
            {busy ? i18n.auth.submitting : title}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function TagSelect({
  i18n,
  value,
  tags,
  onChange,
}: {
  i18n: I18nMessages;
  value: string | null;
  tags: TagRecord[];
  onChange: (tagId: string | null) => void;
}) {
  return (
    <Select.Root
      value={value ?? UNTAGGED_SELECT_VALUE}
      onValueChange={(v) => onChange(v === UNTAGGED_SELECT_VALUE ? null : v)}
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
              (opt) => (
                <Select.Item className="tag-select-item" key={opt.id} value={opt.id}>
                  <Select.ItemText>{opt.name}</Select.ItemText>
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

function FilterButton({
  active,
  icon,
  label,
  count,
  className = "filter-button",
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  count: number;
  className?: string;
  onClick: () => void;
}) {
  return (
    <button className={`${className} ${active ? "is-active" : ""}`} type="button" onClick={onClick}>
      {icon}
      <span>{label}</span>
      <span className="tag-count">{count}</span>
    </button>
  );
}

function WordRow({
  i18n,
  word,
  selected,
  playing,
  onSelect,
  onPlay,
}: {
  i18n: I18nMessages;
  word: WordRecord;
  selected: boolean;
  playing: boolean;
  onSelect: () => void;
  onPlay: () => void;
}) {
  return (
    <div
      className={`word-row ${selected ? "is-selected" : ""}`}
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <button
        className={`play-button ${playing ? "is-playing" : ""}`}
        type="button"
        disabled={!word.hasRecording}
        aria-label={i18n.wordRow.play(word.text)}
        onClick={(e) => {
          e.stopPropagation();
          onPlay();
        }}
      >
        <Play size={15} fill="currentColor" />
      </button>
      <div className="word-row-main">
        <div className="word-row-title">
          <strong>{word.text}</strong>
          <span className="duration">
            {word.hasRecording ? formatDuration(word.audioDurationMs) : i18n.wordRow.noRecording}
          </span>
        </div>
        <p>{word.toneNote || i18n.wordRow.noNote}</p>
      </div>
      <span className="mini-tag" style={{ color: word.tagColor ?? "#64748b" }}>
        {word.tagName ?? i18n.wordRow.untagged}
      </span>
    </div>
  );
}

function AudioRecorder({
  i18n,
  hasExistingRecording,
  hasPendingRecording,
  idleDurationMs,
  onPreview,
  onDiscard,
}: {
  i18n: I18nMessages;
  hasExistingRecording: boolean;
  hasPendingRecording: boolean;
  idleDurationMs: number | null;
  onPreview: (blob: Blob, durationMs: number) => void;
  onDiscard: () => void;
}) {
  const [status, setStatus] = useState<"idle" | "recording" | "processing">("idle");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [level, setLevel] = useState(0);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const animationRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);

  const cleanupMedia = useCallback(() => {
    if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
    animationRef.current = null;
    setLevel(0);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void contextRef.current?.close();
    contextRef.current = null;
  }, []);

  useEffect(
    () => () => {
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      cleanupMedia();
    },
    [cleanupMedia],
  );

  async function startRecording() {
    setRecordingError(null);
    setElapsedMs(0);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined")
      return setRecordingError(i18n.recorder.unsupported);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/mp4",
      ].find((c) => MediaRecorder.isTypeSupported(c));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const audioContext = new AudioContext();
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 1024;
      audioContext.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);

      streamRef.current = stream;
      contextRef.current = audioContext;
      recorderRef.current = recorder;
      chunksRef.current = [];
      startedAtRef.current = performance.now();

      recorder.addEventListener("dataavailable", (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      });
      recorder.addEventListener("stop", () => {
        const durationMs = performance.now() - startedAtRef.current;
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || mimeType || "audio/webm",
        });
        cleanupMedia();
        setElapsedMs(durationMs);
        setStatus("idle");
        if (blob.size > 0) onPreview(blob, durationMs);
        else setRecordingError(i18n.recorder.empty);
      });

      const tick = () => {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const s of samples) {
          const n = (s - 128) / 128;
          sum += n * n;
        }
        setLevel(Math.min(1, Math.sqrt(sum / samples.length) * 3.2));
        setElapsedMs(performance.now() - startedAtRef.current);
        animationRef.current = requestAnimationFrame(tick);
      };

      recorder.start();
      setStatus("recording");
      tick();
    } catch (caught) {
      cleanupMedia();
      setStatus("idle");
      setRecordingError(errorMessage(caught, i18n));
    }
  }

  const activeBars = Math.max(1, Math.round(level * 22));
  return (
    <div className="recorder">
      <div className="recorder-controls">
        {status !== "idle" ? (
          <button
            className="record-button is-recording"
            type="button"
            disabled={status === "processing"}
            onClick={() => {
              if (recorderRef.current?.state === "recording") {
                setStatus("processing");
                recorderRef.current.stop();
              }
            }}
          >
            <Square size={16} fill="currentColor" />
            {status === "processing" ? i18n.recorder.processing : i18n.recorder.stop}
          </button>
        ) : (
          <button className="record-button" type="button" onClick={() => void startRecording()}>
            <Mic size={17} />
            {hasExistingRecording ? i18n.recorder.reRecord : i18n.recorder.record}
          </button>
        )}
        {hasPendingRecording && status !== "recording" ? (
          <button className="secondary-button" type="button" onClick={onDiscard}>
            <RotateCcw size={16} />
            {i18n.recorder.discard}
          </button>
        ) : null}
        <span className="timer">
          {formatDuration(status === "idle" ? idleDurationMs : elapsedMs)}
        </span>
      </div>
      <div
        className={`level-meter ${status === "recording" ? "is-live" : ""}`}
        aria-label={i18n.recorder.inputLevel}
      >
        {Array.from({ length: 22 }, (_, i) => (
          <span key={i} className={status === "recording" && i < activeBars ? "is-active" : ""} />
        ))}
      </div>
      {recordingError ? (
        <div className="inline-warning">
          <AlertCircle size={16} />
          {recordingError}
        </div>
      ) : null}
    </div>
  );
}

function cloudStatusFromAuthState(
  authState: AuthState,
  current: CloudSyncStatus | null,
  assumeCloudEnabled = false,
): CloudSyncStatus {
  if (!authState.user) return createLocalCloudStatus(navigator.onLine);
  const sameUser = current?.user?.uid === authState.user.uid;
  const isEnabled = sameUser ? current.isEnabled || assumeCloudEnabled : assumeCloudEnabled;
  return {
    mode: isEnabled ? "cloud" : "local",
    user: authState.user,
    isEntitled: true,
    isEnabled,
    isOnline: navigator.onLine,
    isSyncing: false,
    pendingRecordingUploads: sameUser ? current.pendingRecordingUploads : 0,
    lastSyncError: null,
  };
}

function isFirestoreOfflineError(caught: unknown): boolean {
  if (typeof caught !== "object" || caught === null) return false;
  if (errorCode(caught) === "unavailable") return true;
  return (
    caught instanceof Error
      ? caught.message
      : String((caught as { message?: unknown }).message ?? "")
  ).includes("client is offline");
}

function errorMessage(caught: unknown, i18n: I18nMessages): string {
  if (caught instanceof DOMException && caught.name === "NotAllowedError")
    return i18n.recorder.microphonePermissionDenied;
  if (isFirestoreOfflineError(caught)) return i18n.errors.firestoreOffline;
  if (caught instanceof Error)
    return i18n.errors.messageOverrides[caught.message] ?? caught.message;
  return i18n.errors.genericFailure;
}

function cloudErrorMessage(caught: unknown, i18n: I18nMessages): string {
  const byCode: Record<string, string> = {
    "auth/email-already-in-use": i18n.errors.authEmailAlreadyInUse,
    "auth/invalid-email": i18n.errors.authInvalidEmail,
    "auth/invalid-credential": i18n.errors.authInvalidCredential,
    "auth/user-not-found": i18n.errors.authInvalidCredential,
    "auth/wrong-password": i18n.errors.authInvalidCredential,
    "auth/weak-password": i18n.errors.authWeakPassword,
    "auth/too-many-requests": i18n.errors.authTooManyRequests,
    "auth/network-request-failed": i18n.errors.authNetworkFailed,
    "auth/requires-recent-login": i18n.errors.authRequiresRecentLogin,
  };
  const code = errorCode(caught);
  return (code && byCode[code]) || errorMessage(caught, i18n);
}

function cloudActivationErrorMessage(caught: unknown, i18n: I18nMessages): string {
  const code = errorCode(caught);
  if (isFirestoreOfflineError(caught) || code === "not-found" || code === "failed-precondition")
    return i18n.errors.cloudActivationUnavailable;
  if (code === "permission-denied") return i18n.errors.cloudActivationPermission;
  return i18n.errors.cloudActivationGeneric(errorMessage(caught, i18n));
}
