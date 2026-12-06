let authToken: string | null = null;

export function setSessionBearerToken(token: string | null): void {
  authToken = token;
}

export function getSessionBearerToken(): string | null {
  return authToken;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (authToken) {
    headers.set("Authorization", `Bearer ${authToken}`);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
    });
  } catch {
    throw new Error(
      "Could not reach the KindBean server. If it just restarted, wait a moment and try again."
    );
  }

  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    if (data.error) {
      throw new Error(data.error);
    }
    if (response.status === 502 || response.status === 503 || response.status === 504) {
      throw new Error(
        "The KindBean server is waking up or restarting. Please wait a few seconds and try again."
      );
    }
    throw new Error(`Request failed (${response.status}). Please try again.`);
  }
  return data;
}

export async function trackPrivacySafeActivity(
  eventType:
    | "feature_opened"
    | "kindscan_used"
    | "verify_earn_used"
    | "empathybot_used"
    | "truthcheck_used"
    | "kindness_lab_used"
    | "story_read"
    | "reward_earned",
  featureName: string,
  summary: string
): Promise<void> {
  try {
    await apiRequest("/api/activity/track", {
      method: "POST",
      body: JSON.stringify({ eventType, featureName, summary }),
    });
  } catch {
    // Non-blocking activity tracking
  }
}
