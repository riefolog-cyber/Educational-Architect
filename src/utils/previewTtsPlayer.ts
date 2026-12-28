import {
  pickBestItalianSpeechVoice,
  prepareTextForSpeech,
  type TtsVoiceName,
} from "./speechUtils";
import { getAuthHeaders } from "../firebase";
import { fetchWithAuthRetry } from "./networkResilience";

const MAX_PREVIEW_TTS_CACHE = 24;

export interface PreviewTtsStateHandlers {
  isCurrent: () => boolean;
  setSpeakingId: (id: string | null) => void;
  setLoadingTtsId: (id: string | null) => void;
  setAudioElement: (audio: HTMLAudioElement | null) => void;
  getAudioElement: () => HTMLAudioElement | null;
  setAbortController: (ctrl: AbortController | null) => void;
}

export function speakPreviewBrowserFallback(
  id: string,
  cleanText: string,
  handlers: Pick<PreviewTtsStateHandlers, "isCurrent" | "setSpeakingId" | "setLoadingTtsId">
): void {
  if (!handlers.isCurrent()) return;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    if (handlers.isCurrent()) {
      handlers.setSpeakingId(null);
      handlers.setLoadingTtsId(null);
    }
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(cleanText);
    utter.lang = "it-IT";
    utter.rate = 0.98;
    const voices = window.speechSynthesis.getVoices?.() || [];
    const bestVoice = pickBestItalianSpeechVoice<SpeechSynthesisVoice>(voices);
    if (bestVoice) utter.voice = bestVoice;
    utter.onend = () => {
      if (handlers.isCurrent()) {
        handlers.setSpeakingId(null);
        handlers.setLoadingTtsId(null);
      }
    };
    utter.onerror = () => {
      if (handlers.isCurrent()) {
        handlers.setSpeakingId(null);
        handlers.setLoadingTtsId(null);
      }
    };
    if (handlers.isCurrent()) {
      handlers.setLoadingTtsId(null);
      handlers.setSpeakingId(id);
      window.speechSynthesis.speak(utter);
    }
  } catch {
    if (handlers.isCurrent()) {
      handlers.setSpeakingId(null);
      handlers.setLoadingTtsId(null);
    }
  }
}

export async function playPreviewTtsItem(params: {
  id: string;
  rawText: string;
  previewVoice: TtsVoiceName;
  blobCache: Map<string, string>;
  handlers: PreviewTtsStateHandlers;
}): Promise<void> {
  const { id, rawText, previewVoice, blobCache, handlers } = params;
  const cleanText = prepareTextForSpeech(rawText);
  if (!cleanText) return;

  const cacheKey = `${previewVoice}|${cleanText}`;

  const playBlobUrl = (blobUrl: string) => {
    if (!handlers.isCurrent()) return;
    const audio = new Audio(blobUrl);
    handlers.setAudioElement(audio);
    audio.onended = () => {
      if (handlers.isCurrent() && handlers.getAudioElement() === audio) {
        handlers.setAudioElement(null);
        handlers.setSpeakingId(null);
        handlers.setLoadingTtsId(null);
      }
    };
    audio.onerror = () => {
      if (handlers.isCurrent() && handlers.getAudioElement() === audio) {
        handlers.setAudioElement(null);
        speakPreviewBrowserFallback(id, cleanText, handlers);
      }
    };
    handlers.setLoadingTtsId(null);
    handlers.setSpeakingId(id);
    audio.play().catch(() => {
      if (handlers.isCurrent() && handlers.getAudioElement() === audio) {
        handlers.setAudioElement(null);
        speakPreviewBrowserFallback(id, cleanText, handlers);
      }
    });
  };

  const cachedUrl = blobCache.get(cacheKey);
  if (cachedUrl) {
    blobCache.delete(cacheKey);
    blobCache.set(cacheKey, cachedUrl);
    playBlobUrl(cachedUrl);
    return;
  }

  handlers.setLoadingTtsId(id);
  const controller = new AbortController();
  handlers.setAbortController(controller);

  try {
    const res = await fetchWithAuthRetry(
      "/api/tts",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text: cleanText,
          voice: previewVoice,
        }),
      },
      getAuthHeaders,
      14_000,
      controller.signal
    );
    if (!handlers.isCurrent()) return;
    const contentType = String(res.headers.get("content-type") || "").toLowerCase();
    if (!res.ok || !contentType.startsWith("audio/")) {
      speakPreviewBrowserFallback(id, cleanText, handlers);
      return;
    }
    const audioBlob = await res.blob();
    if (!handlers.isCurrent()) return;
    if (!audioBlob || audioBlob.size < 128) {
      speakPreviewBrowserFallback(id, cleanText, handlers);
      return;
    }
    const blobUrl = URL.createObjectURL(audioBlob);
    if (blobCache.size >= MAX_PREVIEW_TTS_CACHE) {
      const oldestKey = blobCache.keys().next().value;
      if (oldestKey !== undefined) {
        const oldestUrl = blobCache.get(oldestKey);
        if (oldestUrl) URL.revokeObjectURL(oldestUrl);
        blobCache.delete(oldestKey);
      }
    }
    const prevUrl = blobCache.get(cacheKey);
    if (prevUrl && prevUrl !== blobUrl) {
      try {
        URL.revokeObjectURL(prevUrl);
      } catch {}
    }
    blobCache.set(cacheKey, blobUrl);
    playBlobUrl(blobUrl);
  } catch {
    if (handlers.isCurrent() && !controller.signal.aborted) {
      speakPreviewBrowserFallback(id, cleanText, handlers);
    }
  }
}
