import type { ComponentEndpointInfo } from "../types/developerApi";
import { MonitoringValidationError, object } from "./monitoringValidation";

/** Parses the optional CAMARA endpoint information without inventing a URL scheme. */
export function parseComponentEndpointInfo(
  value: unknown,
  name = "instance.componentEndpointInfo",
): ComponentEndpointInfo[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) throw new MonitoringValidationError(name);

  return value.map((item, index) => {
    const endpointName = `${name}.${index}`;
    const endpoint = object(item, endpointName);
    if (typeof endpoint.interfaceId !== "string" || !endpoint.interfaceId.trim())
      throw new MonitoringValidationError(`${endpointName}.interfaceId`);
    const points = object(endpoint.accessPoints, `${endpointName}.accessPoints`);
    const port = points.port;
    if (typeof port !== "number" || !Number.isInteger(port) || port < 0 || port > 65535)
      throw new MonitoringValidationError(`${endpointName}.accessPoints.port`);

    const addresses: Pick<
      ComponentEndpointInfo["accessPoints"],
      "fqdn" | "ipv4Addresses" | "ipv6Addresses"
    > = {};
    if (points.fqdn !== undefined && points.fqdn !== null) {
      if (typeof points.fqdn !== "string")
        throw new MonitoringValidationError(`${endpointName}.accessPoints.fqdn`);
      addresses.fqdn = points.fqdn;
    }
    for (const field of ["ipv4Addresses", "ipv6Addresses"] as const) {
      const entries = points[field];
      if (entries === undefined || entries === null) continue;
      if (
        !Array.isArray(entries) ||
        entries.some((address) => typeof address !== "string" || !address.trim())
      )
        throw new MonitoringValidationError(`${endpointName}.accessPoints.${field}`);
      addresses[field] = entries as string[];
    }
    if (!addresses.fqdn && !addresses.ipv4Addresses?.length && !addresses.ipv6Addresses?.length)
      throw new MonitoringValidationError(`${endpointName}.accessPoints.address`);

    return { interfaceId: endpoint.interfaceId, accessPoints: { port, ...addresses } };
  });
}

/** Copyable host-and-port values from a CAMARA access point. */
export function formatAccessPointAddresses(endpoint: ComponentEndpointInfo): string[] {
  const { port, fqdn, ipv4Addresses = [], ipv6Addresses = [] } = endpoint.accessPoints;
  const hosts = [fqdn, ...ipv4Addresses, ...ipv6Addresses].filter(
    (host): host is string => typeof host === "string" && Boolean(host),
  );
  return [...new Set(hosts)].map((host) => `${host.includes(":") ? `[${host}]` : host}:${port}`);
}
