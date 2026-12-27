export const DASHBOARD_SAVE_WAIT_MS = 5000;

export function isDashboardCardNavigating(
  navigatingToWorkspace: string | null,
  workspaceId: string
): boolean {
  return navigatingToWorkspace === workspaceId;
}

export function shouldShowDashboardThumbnailImage(
  image: string | undefined,
  failed: boolean
): boolean {
  return Boolean(image) && !failed;
}

export async function waitForDashboardSaves(
  waitForSaves: () => Promise<void>,
  timeoutMs: number = DASHBOARD_SAVE_WAIT_MS
): Promise<void> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      waitForSaves(),
      new Promise<void>((resolve) => {
        timeoutId = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}
