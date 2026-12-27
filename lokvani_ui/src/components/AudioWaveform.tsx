interface AudioWaveformProps {
  active?: boolean;
  tone?: "default" | "light" | "danger";
  bars?: number;
}

export default function AudioWaveform({
  active = true,
  tone = "default",
  bars = 5,
}: AudioWaveformProps) {
  return (
    <span
      className={`audio-waveform tone-${tone}${active ? " is-active" : ""}`}
      aria-hidden="true"
    >
      {Array.from({ length: bars }, (_, idx) => (
        <span
          key={idx}
          className="wave-bar"
          style={{ animationDelay: `${idx * 0.11}s` }}
        />
      ))}
    </span>
  );
}
