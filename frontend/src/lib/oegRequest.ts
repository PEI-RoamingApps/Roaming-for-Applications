import { MonitoringApiError } from "./monitoringApi";

/** One JSON request to OEG through the Portal, with the browser's Portal session. */
export async function oegRequest(
  method: "GET" | "POST" | "DELETE",
  url: string,
  signal: AbortSignal,
  body?: unknown,
): Promise<unknown> {
  const response = await fetch(url, {
    method,
    mode: "same-origin",
    credentials: "same-origin",
    headers:
      body === undefined
        ? { Accept: "application/json" }
        : { Accept: "application/json", "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  if (response.status === 204) return null;
  if (response.ok) return response.json();
  let problem: unknown;
  try {
    problem = await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
  }
  throw new MonitoringApiError(response, problem);
}
