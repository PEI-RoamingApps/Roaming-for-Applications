import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const config = readFileSync(new URL('../../nginx.conf', import.meta.url), 'utf8')
const zone = '9b829776-ba2a-41c5-853a-796a4a0fee14'

it('matches only the nine monitoring paths and the exact session path', () => {
  const expression = config.match(/location ~ "([^"]+)"/)
  expect(expression).not.toBeNull()
  const monitoringPath = new RegExp(expression![1])
  const allowed = [
    '/zones',
    '/federation',
    `/zones/${zone}/resource-usage`,
    `/zones/${zone}/node-resource-usage`,
    `/zones/${zone}/resource-usage/history`,
    `/zones/${zone}/resource-usage/history/comparison`,
    '/operator/resource-usage',
    '/operator/resource-usage/history',
    '/operator/resource-usage/history/comparison',
  ]
  for (const suffix of allowed) expect(monitoringPath.test(`/api/oeg/platform/v1/monitoring${suffix}`)).toBe(true)
  for (const path of [
    '/api/auth/login', '/api/auth/logout', '/api/auth/me/extra', '/api/oeg/',
    '/api/oeg/platform/v1/federation/partners',
    '/api/oeg/platform/v1/monitoring/federation/',
    '/api/oeg/platform/v1/monitoring/federation/partners',
    '/api/oeg/platform/v1/monitoring/federation-extra',
    '/api/oeg/platform/v1/monitoring/zones/all/resource-usage',
    `/api/oeg/platform/v1/monitoring/zones/${zone}/other`,
    `/api/oeg/platform/v1/monitoring/zones/${zone}/resource-usage/history/comparison/extra`,
  ]) expect(monitoringPath.test(path)).toBe(false)
  expect(config).toContain('location = /api/auth/me {')
  expect(config).toContain('location /api/ { return 404; }')
  expect(config).not.toContain('location ^~ /api/')
})

it('restricts methods, cookies, caching and upstream destinations', () => {
  expect(config.match(/if \(\$request_method != GET\) \{ return 405; \}/g)).toHaveLength(2)
  expect(config.match(/proxy_set_header Cookie "oop_session=\$cookie_oop_session"/g)).toHaveLength(2)
  expect(config.match(/proxy_pass_header Set-Cookie/g)).toHaveLength(2)
  expect(config.match(/proxy_cache off/g)).toHaveLength(2)
  expect(config.match(/add_header Cache-Control "private, no-store" always/g)).toHaveLength(2)
  expect(config).toContain('access_log off;')
  expect(config).toContain('server portal.oop.svc.cluster.local:80;')
  expect(config).toContain('proxy_pass http://portal_backend$uri$is_args$args;')
  expect(config).not.toContain('$request_uri')
  expect(config).not.toContain('proxy_set_header Host $http_host')
  expect(config).toContain('location = /api { return 404; }')
  expect(config.match(/proxy_set_header Authorization ""/g)).toHaveLength(2)
})
