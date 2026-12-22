"use client";

import { useId } from "react";
import {
  MOOD_THEME,
  partImageSrc,
  resolveMoodKey,
  type MoodKey,
} from "./moodThemes";

type Props = {
  partId: string;
  moodTheme?: string;
  role?: string;
  imageUrl?: string;
  image?: string;
  height?: number;
};

function Scene({ mood }: { mood: MoodKey }) {
  const m = MOOD_THEME[mood];

  if (mood === "sunlit") {
    return (
      <>
        <circle cx="154" cy="44" r="36" fill={m.highlight} opacity="0.45" />
        <circle cx="154" cy="44" r="24" fill={m.accent} opacity="0.9" />
        <path
          d="M0 108 L38 72 L78 102 L118 64 L162 100 L220 78 L220 140 L0 140 Z"
          fill={m.accent}
          opacity="0.28"
        />
        <path
          d="M0 122 L46 96 L92 120 L140 90 L188 118 L220 104 L220 140 L0 140 Z"
          fill={m.accent}
          opacity="0.42"
        />
        <circle
          cx="72"
          cy="54"
          r="16"
          fill="none"
          stroke={m.accent}
          strokeWidth="2"
        />
        <path d="M72 42 L76 54 L72 66 L68 54 Z" fill={m.accent} />
      </>
    );
  }

  if (mood === "coral") {
    return (
      <>
        <circle cx="110" cy="70" r="46" fill={m.highlight} opacity="0.55" />
        <path
          d="M110 26 L152 44 V78 C152 102 134 116 110 124 C86 116 68 102 68 78 V44 L110 26 Z"
          fill={m.accent}
          opacity="0.88"
        />
        <path d="M110 40 V108" stroke={m.highlight} strokeWidth="2.5" />
        <circle cx="110" cy="72" r="5" fill={m.highlight} />
      </>
    );
  }

  if (mood === "electric") {
    return (
      <>
        <circle cx="110" cy="68" r="52" fill={m.highlight} opacity="0.5" />
        <circle cx="58" cy="38" r="3.5" fill={m.accent} />
        <circle cx="168" cy="46" r="3" fill={m.accent} />
        <circle cx="150" cy="108" r="2.5" fill={m.accent} />
        <path
          d="M122 20 L84 74 H114 L98 122 L144 64 H112 L122 20 Z"
          fill={m.accent}
        />
      </>
    );
  }

  if (mood === "twilight") {
    return (
      <>
        <circle cx="46" cy="28" r="2.2" fill={m.highlight} />
        <circle cx="78" cy="22" r="1.8" fill={m.highlight} />
        <circle cx="168" cy="30" r="2.4" fill={m.highlight} />
        <circle cx="190" cy="52" r="1.6" fill={m.highlight} />
        <circle cx="110" cy="72" r="36" fill={m.highlight} opacity="0.4" />
        <rect
          x="92"
          y="42"
          width="36"
          height="58"
          rx="18"
          fill={m.accent}
          opacity="0.9"
        />
        <circle cx="110" cy="71" r="10" fill={m.highlight} />
        <path
          d="M0 118 C40 104 80 126 120 112 C160 98 190 120 220 110 L220 140 L0 140 Z"
          fill={m.accent}
          opacity="0.35"
        />
      </>
    );
  }

  if (mood === "blossom") {
    return (
      <>
        <circle cx="110" cy="70" r="44" fill={m.highlight} opacity="0.5" />
        {[0, 60, 120, 180, 240, 300].map((deg) => (
          <ellipse
            key={deg}
            cx="110"
            cy="48"
            rx="12"
            ry="22"
            fill={m.accent}
            opacity="0.82"
            transform={`rotate(${deg} 110 70)`}
          />
        ))}
        <circle cx="110" cy="70" r="11" fill={m.highlight} />
      </>
    );
  }

  if (mood === "ember") {
    return (
      <>
        <circle cx="110" cy="74" r="48" fill={m.highlight} opacity="0.45" />
        <path
          d="M110 20 C134 46 150 64 150 88 C150 110 132 126 110 126 C88 126 70 110 70 88 C70 64 86 46 110 20 Z"
          fill={m.accent}
        />
        <path
          d="M110 56 C122 70 130 80 130 94 C130 106 121 114 110 114 C99 114 90 106 90 94 C90 80 98 70 110 56 Z"
          fill={m.highlight}
        />
      </>
    );
  }

  if (mood === "storm") {
    return (
      <>
        <circle cx="158" cy="40" r="20" fill={m.highlight} />
        <path
          d="M0 84 C28 74 52 94 80 84 C108 74 132 94 160 84 C188 74 206 90 220 84 L220 140 L0 140 Z"
          fill={m.accent}
          opacity="0.28"
        />
        <path
          d="M0 102 C30 92 54 112 84 102 C114 92 138 112 168 102 C194 94 210 108 220 102 L220 140 L0 140 Z"
          fill={m.accent}
          opacity="0.4"
        />
        <path
          d="M0 120 C32 112 58 128 88 120 C118 112 146 128 176 120 C198 114 212 124 220 120 L220 140 L0 140 Z"
          fill={m.accent}
          opacity="0.55"
        />
      </>
    );
  }

  return (
    <>
      <circle cx="110" cy="44" r="22" fill={m.accent} opacity="0.9" />
      <path
        d="M0 98 C36 84 70 110 110 96 C150 82 184 108 220 94 L220 140 L0 140 Z"
        fill={m.accent}
        opacity="0.32"
      />
      <path
        d="M0 116 C40 104 78 126 118 114 C158 102 190 122 220 112 L220 140 L0 140 Z"
        fill={m.accent}
        opacity="0.48"
      />
    </>
  );
}

export default function CardArtwork({
  partId,
  moodTheme,
  role,
  imageUrl,
  image,
  height = 148,
}: Props) {
  const reactId = useId().replace(/:/g, "");
  const mood = resolveMoodKey(partId, moodTheme, role);
  const theme = MOOD_THEME[mood];
  const src = partImageSrc({ imageUrl, image });
  const gradientId = `ps-mood-${reactId}`;

  return (
    <div
      className="relative w-full overflow-hidden"
      style={{ height, borderRadius: 11 }}
      data-card-artwork={mood}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          style={{ borderRadius: 11 }}
        />
      ) : (
        <svg
          viewBox="0 0 220 140"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={theme.skyTop} />
              <stop offset="100%" stopColor={theme.skyBottom} />
            </linearGradient>
          </defs>
          <rect width="220" height="140" fill={`url(#${gradientId})`} />
          <Scene mood={mood} />
        </svg>
      )}
    </div>
  );
}
