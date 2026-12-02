import { useCallback, useEffect, useRef, useState } from "react";
import { getLanguage, t } from "./i18n";

type SpeechResult = {
  isFinal: boolean;
  0: { transcript: string };
  length: number;
};

type SpeechResultEvent = {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechResult;
  };
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: SpeechResultEvent) => void) | null;
};

type SpeechConstructor = new () => SpeechRecognitionLike;

function recognitionCtor(): SpeechConstructor | null {
  const scope = window as unknown as {
    SpeechRecognition?: SpeechConstructor;
    webkitSpeechRecognition?: SpeechConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "Нет доступа к микрофону. Разреши его в настройках Windows.",
  "service-not-allowed": "Сервис распознавания речи недоступен.",
  "audio-capture": "Микрофон не найден.",
  network: "Для распознавания речи нужен интернет или системный сервис Windows.",
  "no-speech": "Речь не распознана — попробуй ещё раз.",
};

export function useSpeechRecognition() {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const reference = useRef<SpeechRecognitionLike | null>(null);
  const supported = Boolean(recognitionCtor());

  const stop = useCallback(() => {
    try {
      reference.current?.stop();
    } catch {
      // already stopped
    }
  }, []);

  const start = useCallback(async (onFinal: (text: string) => void): Promise<boolean> => {
    if (reference.current) return false;
    const Constructor = recognitionCtor();
    if (!Constructor) {
      setError("Голосовой ввод не поддерживается этим движком.");
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
    } catch {
      setError("Нет доступа к микрофону. Разреши его в настройках Windows.");
      return false;
    }
    const recognition = new Constructor();
    const current = getLanguage();
    recognition.lang = current === "en" ? "en-US" : current === "uk" ? "uk-UA" : "ru-RU";
    recognition.continuous = true;
    recognition.interimResults = true;
    let finalText = "";
    recognition.onstart = () => {
      setListening(true);
      setError("");
    };
    recognition.onresult = (event) => {
      let interimText = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const text = result[0]?.transcript ?? "";
        if (result.isFinal) finalText += text;
        else interimText += text;
      }
      setInterim(interimText);
      if (finalText.trim()) {
        onFinal(finalText.trim());
        finalText = "";
      }
    };
    recognition.onerror = (event) => {
      if (event.error === "aborted") return;
      setError(ERRORS[event.error] ?? t("Ошибка распознавания: {error}", { error: event.error }));
    };
    recognition.onend = () => {
      if (reference.current === recognition) {
        reference.current = null;
        setListening(false);
        setInterim("");
      }
    };
    try {
      recognition.start();
      reference.current = recognition;
      setInterim("");
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось включить микрофон.");
      return false;
    }
  }, []);

  useEffect(
    () => () => {
      try {
        reference.current?.abort();
      } catch {
        // ignore
      }
      reference.current = null;
    },
    [],
  );

  return {
    supported,
    listening,
    interim,
    error,
    start,
    stop,
    clearError: () => setError(""),
  };
}
