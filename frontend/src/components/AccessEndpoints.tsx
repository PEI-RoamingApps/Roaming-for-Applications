import { useState } from "react";
import { formatAccessPointAddresses } from "../lib/applicationEndpoints";
import type { ComponentEndpointInfo } from "../types/developerApi";

export function AccessEndpoints({ endpoints }: { endpoints?: ComponentEndpointInfo[] }) {
  if (!endpoints?.length) return null;

  return (
    <ul className="space-y-1">
      {endpoints.flatMap((endpoint, endpointIndex) =>
        formatAccessPointAddresses(endpoint).map((address, addressIndex) => (
          <li key={`${endpoint.interfaceId}-${endpointIndex}-${addressIndex}`}>
            <span className="font-medium">{endpoint.interfaceId}:</span>{" "}
            <code className="wrap-anywhere">{address}</code> <CopyEndpoint address={address} />
          </li>
        )),
      )}
    </ul>
  );
}

function CopyEndpoint({ address }: { address: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(address);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <>
      <button
        type="button"
        className="text-button"
        aria-label={`Copy endpoint ${address}`}
        onClick={() => void copy()}
      >
        {state === "copied" ? "Copied" : "Copy"}
      </button>
      {state === "failed" && <span className="text-xs text-amber-900"> Could not copy.</span>}
    </>
  );
}
