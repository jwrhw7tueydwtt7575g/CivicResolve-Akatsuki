import * as Speech from "expo-speech";
import {
  AudioModule,
  setAudioModeAsync,
  type useAudioRecorder,
} from "expo-audio";
import { File } from "expo-file-system";

const TTS_LANG: Record<string, string> = {
  en: "en-IN",
  mr: "mr-IN",
  hi: "hi-IN",
};
let speechRequest = 0;
export async function speakText(
  text?: string,
  lang?: string,
  matchVoice = false,
) {
  if (!text) return;
  try {
    const request = ++speechRequest;
    await Speech.stop();
    if (request !== speechRequest) return;
    const language = TTS_LANG[lang ?? ""] ?? "en-IN";
    const prefix = language.split("-")[0].toLowerCase();
    const voices = matchVoice ? await Speech.getAvailableVoicesAsync() : [];
    const norm = (v: string) => v.replace(/_/g, "-").toLowerCase();
    const voice = matchVoice
      ? (voices.find((v) => norm(v.language) === language.toLowerCase()) ??
        voices.find((v) => norm(v.language).startsWith(prefix + "-")) ??
        voices.find((v) => norm(v.language) === prefix))
      : undefined;
    if (request !== speechRequest) return;
    Speech.speak(
      text,
      voice ? { language, voice: voice.identifier } : { language },
    );
  } catch {
    /* speech engine unavailable; text remains visible */
  }
}
export function stopSpeaking() {
  try {
    speechRequest++;
    void Speech.stop().catch(() => {});
  } catch {
    /* ignore */
  }
}

export type Recorder = ReturnType<typeof useAudioRecorder>;
let recorderQueue: Promise<unknown> = Promise.resolve();
function serialize<T>(work: () => Promise<T>): Promise<T> {
  const next = recorderQueue.then(work, work);
  recorderQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}
export function startCapture(rec: Recorder, seconds: number) {
  return serialize(async () => {
    if (!(await AudioModule.requestRecordingPermissionsAsync()).granted)
      throw Error("Microphone unavailable");
    await setAudioModeAsync({ allowsRecording: true });
    try {
      await rec.prepareToRecordAsync();
      rec.record({ forDuration: seconds });
    } catch (error) {
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      throw error;
    }
  });
}
export function finishCapture(
  rec: Recorder,
  consume?: (file: File) => Promise<void>,
) {
  return serialize(async () => {
    let uri: string | null = null;
    try {
      await rec.stop().catch((err) => {
        if (consume) throw err;
      });
      uri = rec.uri;
      if (!uri || !consume) return;
      const file = new File(uri);
      if (!file.exists || file.size <= 0) throw Error("Empty recording");
      if (file.size > 6000000) throw Error("6 MB");
      await consume(file);
    } finally {
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      const target = uri ?? rec.uri;
      if (target) {
        try {
          const file = new File(target);
          if (file.exists) file.delete();
        } catch {
          /* ignore cleanup failure so caller sees original error */
        }
      }
    }
  });
}
