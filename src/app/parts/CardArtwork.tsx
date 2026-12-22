"use client";

import { useId } from "react";
import { MOOD_THEME, type MoodKey } from "./moodThemes";

export default function CardArtwork({
  mood,
  height = 148,
  imageUrl,
}: {
  mood: MoodKey;
  height?: number;
  imageUrl?: string | null;
}) {
  const m = MOOD_THEME[mood];
  const uid = useId().replace(/:/g, "");
  const gradId = `grad-${mood}-${height}-${uid}`;
  if (imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt=""
        data-card-artwork={mood}
        style={{ display: "block", width: "100%", height, objectFit: "cover", borderRadius: 11 }}
      />
    );
  }
  return (
    <svg
      width="100%"
      height={height}
      viewBox="0 0 220 140"
      preserveAspectRatio="xMidYMid slice"
      data-card-artwork={mood}
      style={{ display: "block", borderRadius: 11 }}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0%" stopColor={m.skyTop} />
          <stop offset="100%" stopColor={m.skyBottom} />
        </linearGradient>
      </defs>
      <rect width="220" height="140" fill={`url(#${gradId})`} />

      {mood === "sunlit" && (
        <>
          <circle cx="154" cy="44" r="24" fill={m.highlight} fillOpacity="0.88" />
          <circle cx="154" cy="44" r="36" fill={m.highlight} fillOpacity="0.22" />
          <path d="M0 112 L58 68 L112 104 L166 74 L220 108 L220 140 L0 140 Z" fill={m.accent} fillOpacity="0.24" />
          <path d="M0 124 L74 92 L138 118 L220 96 L220 140 L0 140 Z" fill={m.accent} fillOpacity="0.42" />
          <circle cx="72" cy="54" r="18" stroke={m.accent} strokeOpacity="0.55" strokeWidth="1.5" fill="none" />
          <polygon points="72,38 76,54 72,70 68,54" fill={m.accent} fillOpacity="0.72" />
        </>
      )}

      {mood === "coral" && (
        <>
          <circle cx="110" cy="70" r="46" fill={m.highlight} fillOpacity="0.32" />
          <path
            d="M110 26 L152 44 V78 C152 102 134 116 110 124 C86 116 68 102 68 78 V44 L110 26 Z"
            fill={m.highlight}
            fillOpacity="0.72"
            stroke={m.accent}
            strokeWidth="2.2"
          />
          <path d="M110 38 V112" stroke={m.accent} strokeWidth="1.6" strokeOpacity="0.55" />
          <circle cx="110" cy="70" r="9" fill={m.frame} />
        </>
      )}

      {mood === "electric" && (
        <>
          <circle cx="110" cy="68" r="52" fill={m.highlight} fillOpacity="0.26" />
          <circle cx="52" cy="36" r="6" fill={m.highlight} fillOpacity="0.8" />
          <circle cx="174" cy="48" r="4" fill={m.highlight} fillOpacity="0.75" />
          <circle cx="164" cy="108" r="5" fill={m.highlight} fillOpacity="0.6" />
          <path
            d="M122 20 L84 74 H114 L98 122 L144 64 H112 L122 20 Z"
            fill={m.highlight}
            fillOpacity="0.9"
            stroke={m.accent}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </>
      )}

      {mood === "twilight" && (
        <>
          <circle cx="48" cy="34" r="2.2" fill={m.highlight} />
          <circle cx="172" cy="30" r="2.8" fill={m.highlight} />
          <circle cx="152" cy="54" r="1.8" fill={m.highlight} />
          <circle cx="64" cy="62" r="1.8" fill={m.highlight} />
          <circle cx="110" cy="72" r="36" fill={m.highlight} fillOpacity="0.30" />
          <rect x="92" y="42" width="36" height="58" rx="18" fill={m.highlight} fillOpacity="0.85" stroke={m.accent} strokeWidth="2" />
          <circle cx="110" cy="71" r="10" fill={m.frame} />
          <path d="M0 118 Q110 98 220 118 L220 140 L0 140 Z" fill={m.accent} fillOpacity="0.32" />
        </>
      )}

      {mood === "blossom" && (
        <>
          <circle cx="110" cy="70" r="44" fill={m.highlight} fillOpacity="0.36" />
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <ellipse
              key={deg}
              cx="110"
              cy="46"
              rx="14"
              ry="24"
              fill={m.highlight}
              fillOpacity="0.82"
              stroke={m.accent}
              strokeOpacity="0.45"
              strokeWidth="1.2"
              transform={`rotate(${deg} 110 70)`}
            />
          ))}
          <circle cx="110" cy="70" r="11" fill={m.frame} />
        </>
      )}

      {mood === "ember" && (
        <>
          <circle cx="110" cy="74" r="48" fill={m.highlight} fillOpacity="0.34" />
          <path
            d="M110 20 C134 46 150 64 150 88 C150 110 132 126 110 126 C88 126 70 110 70 88 C70 64 86 46 110 20 Z"
            fill={m.highlight}
            fillOpacity="0.82"
            stroke={m.accent}
            strokeWidth="2"
          />
          <path
            d="M110 56 C122 70 130 80 130 94 C130 106 121 114 110 114 C99 114 90 106 90 94 C90 80 98 70 110 56 Z"
            fill={m.frame}
            fillOpacity="0.85"
          />
        </>
      )}

      {mood === "storm" && (
        <>
          <circle cx="158" cy="40" r="20" fill={m.highlight} fillOpacity="0.72" />
          <path d="M0 84 Q55 62 110 84 T220 84 L220 140 L0 140 Z" fill={m.accent} fillOpacity="0.22" />
          <path d="M0 102 Q55 82 110 102 T220 102 L220 140 L0 140 Z" fill={m.accent} fillOpacity="0.38" />
          <path d="M0 120 Q55 104 110 120 T220 120 L220 140 L0 140 Z" fill={m.accent} fillOpacity="0.58" />
        </>
      )}

      {mood === "meadow" && (
        <>
          <circle cx="110" cy="44" r="22" fill={m.highlight} fillOpacity="0.88" />
          <path d="M0 98 Q62 72 126 94 T220 86 L220 140 L0 140 Z" fill={m.frame} fillOpacity="0.34" />
          <path d="M0 116 Q80 94 150 114 T220 108 L220 140 L0 140 Z" fill={m.accent} fillOpacity="0.48" />
        </>
      )}
    </svg>
  );
}
