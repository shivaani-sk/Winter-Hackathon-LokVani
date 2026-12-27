import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Mic, Square, X } from "lucide-react";
import { useText, type TextKey } from "../i18n.ts";
import AudioWaveform from "./AudioWaveform.tsx";

// Sarvam accepts up to 30 seconds of audio
const MAX_SECONDS = 28;

interface MicButtonProps {
  disabled?: boolean;
  onRecorded: (audio: Blob) => void;
  onError: (message: TextKey) => void;
}

function formatSeconds(total: number): string {
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export default function MicButton({
  disabled = false,
  onRecorded,
  onError,
}: MicButtonProps) {
  const t = useText();
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  function stopTracks() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  function clearTimer() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      clearTimer();
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      stopTracks();
    };
  }, []);

  async function startRecording() {
    if (disabled || recording) return;
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      onError("err_mic_unsupported");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/mp4",
      ];
      const mimeType = preferredTypes.find((type) =>
        MediaRecorder.isTypeSupported(type)
      );
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      cancelledRef.current = false;
      streamRef.current = stream;
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        clearTimer();
        stopTracks();
        setRecording(false);
        setSeconds(0);
        if (!cancelledRef.current && chunksRef.current.length > 0) {
          const blob = new Blob(chunksRef.current, {
            type: recorder.mimeType || "audio/webm",
          });
          onRecorded(blob);
        }
        chunksRef.current = [];
        recorderRef.current = null;
      };

      recorder.start();
      setRecording(true);
      setSeconds(0);
      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        setSeconds(elapsed);
        if (elapsed >= MAX_SECONDS && recorder.state !== "inactive") recorder.stop();
      }, 1000);
    } catch {
      stopTracks();
      onError("err_mic_blocked");
    }
  }

  function stopAndSend() {
    cancelledRef.current = false;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  }

  function cancelRecording() {
    cancelledRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  }

  if (recording) {
    return (
      <motion.div
        className="mic-recording-controls"
        role="status"
        aria-live="polite"
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className="mic-pulse-wrap" aria-hidden="true">
          <span className="mic-pulse-ring" />
          <span className="rec-dot" />
        </span>
        <AudioWaveform active tone="danger" bars={5} />
        <span className="rec-time">{formatSeconds(seconds)}</span>
        <button
          type="button"
          className="mic-action mic-cancel"
          onClick={cancelRecording}
          aria-label={t("cancel_recording")}
          title={t("cancel")}
        >
          <X size={14} strokeWidth={2.2} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="mic-action mic-stop"
          onClick={stopAndSend}
          aria-label={t("stop_send")}
          title={t("stop_send")}
        >
          <Square size={10} fill="currentColor" aria-hidden="true" />
        </button>
      </motion.div>
    );
  }

  return (
    <motion.button
      type="button"
      className="btn-mic"
      onClick={() => void startRecording()}
      disabled={disabled}
      whileHover={disabled ? undefined : { scale: 1.06 }}
      whileTap={disabled ? undefined : { scale: 0.94 }}
      aria-label={t("mic")}
      title={t("mic")}
    >
      <Mic size={17} strokeWidth={1.95} aria-hidden="true" />
    </motion.button>
  );
}
