"use client";

import posthog from "posthog-js";
import type { CaptureResult, Properties } from "posthog-js";
import { PostHogProvider as PHProvider, usePostHog } from "posthog-js/react";
import { Suspense, useEffect } from "react";
import { usePathname } from "next/navigation";

const URL_PROPERTY_KEYS = new Set([
  "$current_url",
  "$referrer",
  "$initial_current_url",
  "$initial_referrer",
  "$session_entry_url",
  "$session_entry_referrer",
  "$external_click_url",
]);

function stripQueryAndHash(value: string): string {
  if (!value || value === "$direct") return value;

  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    const queryIndex = value.indexOf("?");
    const hashIndex = value.indexOf("#");
    const cutIndex = [queryIndex, hashIndex]
      .filter((index) => index >= 0)
      .sort((a, b) => a - b)[0];
    return cutIndex === undefined ? value : value.slice(0, cutIndex);
  }
}

function sanitizeProperties(properties: Properties | undefined): Properties | undefined {
  if (!properties) return properties;

  const sanitized: Properties = { ...properties };
  for (const [key, value] of Object.entries(sanitized)) {
    if (typeof value !== "string") continue;
    if (URL_PROPERTY_KEYS.has(key) || /^https?:\/\//i.test(value)) {
      sanitized[key] = stripQueryAndHash(value);
    }
  }
  return sanitized;
}

function sanitizeEvent(event: CaptureResult | null): CaptureResult | null {
  if (!event) return event;

  return {
    ...event,
    properties: sanitizeProperties(event.properties) ?? event.properties,
    $set: sanitizeProperties(event.$set),
    $set_once: sanitizeProperties(event.$set_once),
  };
}

export function PostHogProvider({ children }: { children: React.ReactNode }) {
  const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;

  useEffect(() => {
    if (!posthogKey) return;

    posthog.init(posthogKey, {
      api_host: "/ingest",
      ui_host: "https://us.posthog.com",
      capture_pageview: false, // We capture pageviews manually
      capture_pageleave: true, // Keep pageleave capture
      debug: process.env.NODE_ENV === "development",
      autocapture: false,
      rageclick: false,
      disable_session_recording: true,
      capture_heatmaps: false,
      capture_dead_clicks: false,
      disable_surveys: true,
      capture_exceptions: false,
      before_send: sanitizeEvent,
    });
  }, [posthogKey]);

  if (!posthogKey) {
    return <>{children}</>;
  }

  return (
    <PHProvider client={posthog}>
      <SuspendedPostHogPageView />
      {children}
    </PHProvider>
  );
}

function PostHogPageView() {
  const pathname = usePathname();
  const posthogClient = usePostHog();

  useEffect(() => {
    if (pathname && posthogClient) {
      posthogClient.capture("$pageview", {
        $current_url: window.origin + pathname,
      });
    }
  }, [pathname, posthogClient]);

  return null;
}

function SuspendedPostHogPageView() {
  return (
    <Suspense fallback={null}>
      <PostHogPageView />
    </Suspense>
  );
}
