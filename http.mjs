// Fetches JSON with a per-attempt timeout and linear backoff between attempts.
export async function getJson(url, {attempts = 3, timeoutMs = 12000, retryDelayMs = 1000} = {}) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, {signal: AbortSignal.timeout(timeoutMs), redirect: 'error'});
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, retryDelayMs * attempt));
    }
  }
  throw lastError;
}
