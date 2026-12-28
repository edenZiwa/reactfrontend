const DEFAULT_TIMEOUT_MS = 25_000;

function getDispatchUrl(apiBaseUrl) {
  if (typeof apiBaseUrl !== "string" || !apiBaseUrl.trim()) {
    throw new Error("Email dispatcher is missing API_BASE_URL.");
  }

  const base = new URL(apiBaseUrl);
  if (base.protocol !== "https:") {
    throw new Error("Email dispatcher API_BASE_URL must use HTTPS.");
  }
  if (base.username || base.password || base.search || base.hash) {
    throw new Error("Email dispatcher API_BASE_URL must not contain credentials, query parameters, or a fragment.");
  }

  return new URL("auth/internal/email/dispatch", base.href.endsWith("/") ? base : new URL(`${base.href}/`));
}

export default {
  async scheduled(_controller, env) {
    if (typeof env.INTERNAL_JOB_TOKEN !== "string" || !env.INTERNAL_JOB_TOKEN.trim()) {
      throw new Error("Email dispatcher is missing INTERNAL_JOB_TOKEN.");
    }

    const endpoint = getDispatchUrl(env.API_BASE_URL);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.INTERNAL_JOB_TOKEN}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });

    if (!response.ok) {
      // Do not log response bodies: upstream errors can contain personal or operational data.
      throw new Error(`Email dispatch API returned HTTP ${response.status}.`);
    }

    // Consume the response so the connection can be safely released. Never log
    // recipient addresses, provider IDs, response bodies, or the bearer secret.
    await response.arrayBuffer();
  },
};
