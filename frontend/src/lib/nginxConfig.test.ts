import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const config = readFileSync(new URL("../../nginx.conf", import.meta.url), "utf8");
const zone = "9b829776-ba2a-41c5-853a-796a4a0fee14";

it("matches only the ten monitoring paths and the exact session path", () => {
  const expression = config.match(/location ~ "([^"]+)"/);
  expect(expression).not.toBeNull();
  const monitoringPath = new RegExp(expression![1]);
  const allowed = [
    "/zones",
    "/zones/capacity",
    "/federation",
    `/zones/${zone}/resource-usage`,
    `/zones/${zone}/node-resource-usage`,
    `/zones/${zone}/resource-usage/history`,
    `/zones/${zone}/resource-usage/history/comparison`,
    "/operator/resource-usage",
    "/operator/resource-usage/history",
    "/operator/resource-usage/history/comparison",
  ];
  for (const suffix of allowed)
    expect(monitoringPath.test(`/api/oeg/platform/v1/monitoring${suffix}`)).toBe(true);
  for (const path of [
    "/api/auth/login",
    "/api/auth/logout",
    "/api/auth/me/extra",
    "/api/oeg/",
    "/api/oeg/platform/v1/federation/partners",
    "/api/oeg/platform/v1/monitoring/federation/",
    "/api/oeg/platform/v1/monitoring/federation/partners",
    "/api/oeg/platform/v1/monitoring/federation-extra",
    "/api/oeg/platform/v1/monitoring/zones/all/resource-usage",
    `/api/oeg/platform/v1/monitoring/zones/${zone}/other`,
    "/api/oeg/platform/v1/monitoring/zones/capacity/extra",
    `/api/oeg/platform/v1/monitoring/zones/${zone}/capacity`,
    `/api/oeg/platform/v1/monitoring/zones/${zone}/resource-usage/history/comparison/extra`,
  ])
    expect(monitoringPath.test(path)).toBe(false);
  expect(config).toContain("location = /api/auth/me {");
  expect(config).toContain("location /api/ { return 404; }");
  expect(config).not.toContain("location ^~ /api/");
});

it("restricts methods, cookies, caching and upstream destinations", () => {
  expect(config.match(/if \(\$request_method != GET\) \{ return 405; \}/g)).toHaveLength(5);
  expect(config.match(/if \(\$request_method != POST\) \{ return 405; \}/g)).toHaveLength(2);
  expect(config.match(/if \(\$request_method != DELETE\) \{ return 405; \}/g)).toHaveLength(2);
  expect(
    config.match(/if \(\$request_method !~ \^\(GET\|POST\)\$\) \{ return 405; \}/g),
  ).toHaveLength(2);
  expect(config.match(/proxy_set_header Cookie "oop_session=\$cookie_oop_session"/g)).toHaveLength(
    11,
  );
  expect(config.match(/proxy_pass_header Set-Cookie/g)).toHaveLength(11);
  expect(config.match(/proxy_cache off/g)).toHaveLength(11);
  expect(config.match(/add_header Cache-Control "private, no-store" always/g)).toHaveLength(11);
  expect(config).toContain("access_log off;");
  expect(config).toContain("server portal.oop.svc.cluster.local:80;");
  expect(config).toContain("proxy_pass http://portal_backend$uri$is_args$args;");
  expect(config).not.toContain("$request_uri");
  expect(config).toContain("location = /api { return 404; }");
  expect(config.match(/proxy_set_header Authorization ""/g)).toHaveLength(11);
});

it("opens only the developer reads and specified application, usage, federation and alert routes", () => {
  const locations = [...config.matchAll(/location ~ "([^"]+)" \{([\s\S]*?)\n    \}/g)].map(
    ([, expression, body]) => ({ path: new RegExp(expression), body }),
  );
  expect(locations).toHaveLength(10);
  const applications = "/api/oeg/edge-application-management/v0.1alpha1";
  const developer = "/api/oeg/platform/v1/developer";
  const partners = "/api/oeg/platform/v1/federation/partners";
  const federations = `${partners}/${zone}/federations`;
  const alerts = "/api/oeg/platform/v1/alerts";
  const match = (path: string) => locations.filter((item) => item.path.test(path));

  for (const path of [
    partners,
    federations,
    `${federations}/fed-ctx-1/history`,
    `${applications}/edge-cloud-zones`,
    `${developer}/alerts`,
    `${developer}/operations`,
    `${developer}/notification-failures`,
    `${developer}/applications/${zone}/resource-usage`,
    `${developer}/applications/${zone}/resource-usage/history`,
    alerts,
  ]) {
    expect(match(path)).toHaveLength(1);
    expect(match(path)[0].body).toContain("$request_method != GET");
  }

  // Collection routes keep their reads and exact POST writes; UUID resource routes only allow
  // DELETE. Writes preserve the port required by the Portal's Origin check.
  const readWrite = [
    `${applications}/apps`,
    `${applications}/appinstances`,
    `${applications}/deployments`,
  ];
  for (const path of readWrite) {
    expect(match(path)).toHaveLength(1);
    expect(match(path)[0].body).toContain("$request_method !~ ^(GET|POST)$");
    expect(match(path)[0].body).toContain("proxy_set_header Host $http_host;");
  }

  const deletions = [
    `${applications}/apps/${zone}`,
    `${applications}/appinstances/${zone}`,
    `${applications}/deployments/${zone}`,
  ];
  for (const path of deletions) {
    expect(match(path)).toHaveLength(1);
    expect(match(path)[0].body).toContain("$request_method != DELETE");
    expect(match(path)[0].body).toContain("proxy_set_header Host $http_host;");
  }

  const writes = [
    `${federations}/fed-ctx-1/renew`,
    `${alerts}/${zone}/acknowledge`,
    `${alerts}/${zone}/resolve`,
  ];
  for (const path of writes) {
    expect(match(path)).toHaveLength(1);
    expect(match(path)[0].body).toContain("$request_method != POST");
  }
  const subscriptions = `${developer}/usage-subscriptions`;
  const collection = match(subscriptions);
  expect(collection).toHaveLength(1);
  expect(collection[0].body).toContain("$request_method !~ ^(GET|POST)$");
  const subscription = match(`${subscriptions}/${zone}`);
  expect(subscription).toHaveLength(1);
  expect(subscription[0].body).toContain("$request_method != DELETE");

  const writePaths = [
    ...readWrite,
    ...deletions,
    ...writes,
    subscriptions,
    `${subscriptions}/${zone}`,
  ];
  const writeLocations = locations.filter((item) =>
    writePaths.some((path) => item.path.test(path)),
  );
  expect(writeLocations).toHaveLength(6);
  // Only write locations keep the port in Host: the Portal compares it with Origin.
  expect(
    locations.filter((item) => item.body.includes("proxy_set_header Host $http_host;")),
  ).toEqual(writeLocations);
  expect(config).not.toContain("proxy_set_header Origin");

  for (const path of [
    `${partners}/`,
    `${partners}/${zone}`,
    `${partners}/all/federations`,
    `${federations}/fed-ctx-1`,
    `${federations}/fed-ctx-1/zones`,
    `${federations}/fed-ctx-1/renew/extra`,
    `${federations}/../renew`,
    `${applications}/apps/not-a-uuid`,
    `${applications}/apps/`,
    `${applications}/apps-extra`,
    `${applications}/clusters`,
    `${developer}/other`,
    `${developer}/applications/all/resource-usage`,
    `${developer}/applications/${zone}/resource-usage/`,
    `${developer}/applications/${zone}/resource-usage/history/comparison`,
    `${developer}/applications/${zone}/resource-usage/history/extra`,
    `${developer}/usage-subscriptions/`,
    `${developer}/usage-subscriptions/all`,
    `${developer}/usage-subscriptions/${zone}/extra`,
    "/api/oeg/edge-application-management/v0x1alpha1/apps",
    "/api/oeg/platform/v1/federation/identity",
    "/api/oeg/platform/v1/federation/agreements",
    `${alerts}/`,
    `${alerts}/${zone}`,
    `${alerts}/all/resolve`,
    `${alerts}/${zone}/resolve/extra`,
    `${alerts}/${zone}/delete`,
    "/api/oeg/platform/v1/alerts-extra",
    `${developer}/notification-failures/`,
    `${developer}/notification-failures/${zone}`,
  ])
    expect(match(path)).toHaveLength(0);
});
