import { Directory, File, Paths } from "expo-file-system";
import type { RecordingFileStore } from "./types";

export const expoRecordingFiles: RecordingFileStore = {
  async copyRecordingToLibrary(sourceUri, wordId) {
    const dir = new Directory(Paths.document, "recordings");
    dir.create({ idempotent: true, intermediates: true });
    const ext = (sourceUri.split("?")[0] ?? sourceUri).match(/\.[a-z0-9]+$/i)?.[0] ?? ".m4a";
    const target = new File(dir, `${wordId}-${Date.now()}${ext}`);
    await new File(sourceUri).copy(target);
    return target.uri;
  },

  async deleteRecording(uri) {
    if (!uri) return;
    try {
      const file = new File(uri);
      if (file.exists) file.delete();
    } catch {
      // Missing temp files should not block saving or deleting vocabulary metadata.
    }
  },
};
