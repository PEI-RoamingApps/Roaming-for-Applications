import { formatAccessPointAddresses } from "../lib/applicationEndpoints";
import type { ComponentEndpointInfo } from "../types/developerApi";

export function AccessEndpoints({ endpoints }: { endpoints?: ComponentEndpointInfo[] }) {
  if (!endpoints?.length) return null;

  return (
    <ul className="space-y-1">
      {endpoints.flatMap((endpoint, endpointIndex) =>
        formatAccessPointAddresses(endpoint).map((address, addressIndex) => (
          <li key={`${endpoint.interfaceId}-${endpointIndex}-${addressIndex}`}>
            <code className="wrap-anywhere">{address}</code>
          </li>
        )),
      )}
    </ul>
  );
}
