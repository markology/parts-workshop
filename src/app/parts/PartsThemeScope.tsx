"use client";

import type { CSSProperties, ReactNode } from "react";
import { getTheme } from "@/features/workspace/constants/theme";
import { useThemeContext } from "@/state/context/ThemeContext";

/** Workspace node colors, scoped so the surrounding dashboard stays unchanged. */
export default function PartsThemeScope({ children }: { children: ReactNode }) {
  const { isDark, activeTheme } = useThemeContext();
  const themeName =
    activeTheme === "cherry" && isDark ? "cherry" : isDark ? "dark" : "light";
  const theme = getTheme(themeName);
  const style = {
    "--theme-workspace": theme.workspace,
    "--theme-background-gradient": theme.backgroundGradient,
    "--theme-card": theme.card,
    "--theme-modal": theme.modal,
    "--theme-sidebar": theme.sidebar,
    "--theme-elevated": theme.elevated,
    "--theme-surface": theme.surface,
    "--theme-button": theme.button,
    "--theme-button2": theme.button2,
    "--theme-button-hover": theme.buttonHover,
    "--theme-button-active": theme.buttonActive,
    "--theme-button-text": theme.buttonText,
    "--theme-text-primary": theme.textPrimary,
    "--theme-text-secondary": theme.textSecondary,
    "--theme-text-muted": theme.textMuted,
    "--theme-border": theme.border,
    "--theme-border-subtle": theme.borderSubtle,
    "--theme-accent": theme.accent,
    "--theme-accent-hover": theme.accentHover,
    "--theme-accent-active": theme.accentActive,
    "--theme-journal-icon-button-bg": theme.journalIconButtonBg,
    "--theme-journal-icon-button-color": theme.journalIconButtonColor,
    "--theme-journal-icon-button-hover-color": theme.journalIconButtonHoverColor,
  } as CSSProperties;

  return (
    <div className={`parts-pinned-scope theme-${themeName}`} style={style}>
      {children}
    </div>
  );
}
