import { expect, it } from "vitest";
import { formatAccessPointAddresses, parseComponentEndpointInfo } from "./applicationEndpoints";

it("parses CAMARA component endpoints and formats each host with its port", () => {
  const endpoints = parseComponentEndpointInfo([
    {
      interfaceId: "http",
      accessPoints: {
        port: 31291,
        fqdn: "workload.example.test",
        ipv4Addresses: ["192.0.2.9"],
        ipv6Addresses: ["2001:db8::9"],
      },
    },
  ]);

  expect(endpoints?.[0].interfaceId).toBe("http");
  expect(formatAccessPointAddresses(endpoints![0])).toEqual([
    "workload.example.test:31291",
    "192.0.2.9:31291",
    "[2001:db8::9]:31291",
  ]);
});

it("treats omitted endpoint information as unavailable and rejects malformed access points", () => {
  expect(parseComponentEndpointInfo(undefined)).toBeUndefined();
  expect(parseComponentEndpointInfo(null)).toBeUndefined();
  expect(() =>
    parseComponentEndpointInfo([{ interfaceId: "http", accessPoints: { port: 80 } }]),
  ).toThrow("instance.componentEndpointInfo.0.accessPoints.address");
});
