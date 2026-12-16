import type { CloudSyncStatus, CloudUser, TagRecord, WordRecord } from "../../shared/types";

const FIXTURE_TIMESTAMP = "2026-01-15T09:30:00.000Z";
export const fixtureAppVersion = "0.1.9";

export const fixtureTags: TagRecord[] = [
  { id: "tag-daily", name: "Daily phrases", color: "#2563eb", wordCount: 2 },
  { id: "tag-lesson-1", name: "Lesson 1", color: "#059669", wordCount: 1 },
  { id: "tag-place", name: "Places", color: "#7c3aed", wordCount: 1 },
];

function fixtureWord(overrides: Partial<WordRecord> & Pick<WordRecord, "id" | "text">): WordRecord {
  return {
    tagId: null,
    tagName: null,
    tagColor: null,
    toneNote: "",
    audioDurationMs: null,
    hasRecording: false,
    createdAt: FIXTURE_TIMESTAMP,
    updatedAt: FIXTURE_TIMESTAMP,
    ...overrides,
  };
}

export const fixtureWords: WordRecord[] = [
  fixtureWord({
    id: "word-1",
    text: "侬好",
    tagId: "tag-daily",
    tagName: "Daily phrases",
    tagColor: "#2563eb",
    toneNote: "Open softly; keep the second syllable short.",
    audioDurationMs: 2400,
    hasRecording: true,
  }),
  fixtureWord({
    id: "word-2",
    text: "辰光",
    tagId: "tag-lesson-1",
    tagName: "Lesson 1",
    tagColor: "#059669",
    toneNote: "Do not drag the first syllable.",
    audioDurationMs: 61_000,
    hasRecording: true,
  }),
  fixtureWord({
    id: "word-3",
    text: "弄堂",
    tagId: "tag-place",
    tagName: "Places",
    tagColor: "#7c3aed",
    toneNote: "The second syllable is lighter and falls.",
  }),
  fixtureWord({
    id: "word-4",
    text: "谢谢侬",
    tagId: "tag-daily",
    tagName: "Daily phrases",
    tagColor: "#2563eb",
  }),
  fixtureWord({ id: "word-5", text: "落雨" }),
];

const LARGE_LIBRARY_NEWEST_TIME = Date.parse(FIXTURE_TIMESTAMP);
const LARGE_LIBRARY_STEP_MS = 60_000;

export function buildLargeFixtureLibrary(count: number): WordRecord[] {
  return Array.from({ length: count }, (_, index) => {
    const template = fixtureWords[index % fixtureWords.length];
    const timestamp = new Date(
      LARGE_LIBRARY_NEWEST_TIME - index * LARGE_LIBRARY_STEP_MS,
    ).toISOString();
    return {
      ...template,
      id: `bulk-word-${index + 1}`,
      text: `${template.text} ${index + 1}`,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
  });
}

export const fixtureWordWithRecording = fixtureWords[0];
export const fixtureWordWithoutRecording = fixtureWords[4];

export const fixtureVerifiedUser: CloudUser = {
  uid: "user-1",
  email: "learner@example.com",
  emailVerified: true,
};

export const fixtureUnverifiedUser: CloudUser = { ...fixtureVerifiedUser, emailVerified: false };

export const localCloudStatus: CloudSyncStatus = {
  mode: "local",
  user: null,
  isEntitled: false,
  isEnabled: false,
  isOnline: true,
  isSyncing: false,
  pendingRecordingUploads: 0,
  lastSyncError: null,
};

export const syncedCloudStatus: CloudSyncStatus = {
  ...localCloudStatus,
  mode: "cloud",
  user: fixtureVerifiedUser,
  isEntitled: true,
  isEnabled: true,
};
