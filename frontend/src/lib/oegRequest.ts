import { MonitoringApiError } from "./monitoringApi";

/** One JSON request to OEG through the Portal, with the browser's Portal session. */
export async function oegRequest(
  method: "GET" | "POST" | "DELETE",
  url: string,
  signal: AbortSignal,
  body?: unknown,
): Promise<unknown> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const init: RequestInit = {
    method,
    mode: "same-origin",
    credentials: "same-origin",
    headers,
    signal,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await fetch(url, init);
  if (response.ok) {
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }
  let responseBody: unknown;
  try {
    responseBody = await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
  }
  throw new MonitoringApiError(response, responseBody);
}
