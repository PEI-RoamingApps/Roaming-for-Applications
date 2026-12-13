import { MonitoringApiError } from "./monitoringApi";

/** One JSON request to OEG through the Portal, with the browser's Portal session. */
export async function oegRequest(
  method: "GET" | "POST",
  url: string,
  signal: AbortSignal,
): Promise<unknown> {
  const response = await fetch(url, {
    method,
    mode: "same-origin",
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    signal,
  });
  if (response.ok) return response.json();
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
  }
  throw new MonitoringApiError(response, body);
}
