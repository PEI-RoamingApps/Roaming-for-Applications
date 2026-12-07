import { createElement, useState, type ReactElement } from 'react'
import { afterAll, expect, it, vi } from 'vitest'
import type { PortalSessionResponse, SessionCheckState } from '../lib/session'

vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return { ...react, useState: vi.fn(), useEffect: vi.fn() }
})

vi.stubGlobal('window', { location: { hostname: 'localhost' } })
const { SessionGuard } = await import('./SessionGuard')
afterAll(() => vi.unstubAllGlobals())

const operator: PortalSessionResponse = {
  subject: 'first-subject',
  username: null,
  email: null,
  roles: ['operator'],
  organization: null,
  scopes: [],
  products: ['monitoring'],
}

function renderOperator(state: SessionCheckState, child: ReactElement): ReactElement {
  vi.mocked(useState)
    .mockImplementationOnce(() => [state, vi.fn()] as never)
    .mockImplementationOnce(() => [0, vi.fn()] as never)
  return SessionGuard({ children: child }) as ReactElement
}

it('keeps the dashboard key for the same operator and changes it for a new subject', () => {
  const child = createElement('div', null, 'Dashboard')
  const first = renderOperator({ kind: 'operator', user: operator }, child)
  const refreshed = renderOperator({ kind: 'operator', user: { ...operator, email: 'new@example.com' } }, child)
  const changed = renderOperator({ kind: 'operator', user: { ...operator, subject: 'second-subject' } }, child)

  expect(first.key).toBe('first-subject')
  expect(refreshed.key).toBe(first.key)
  expect(changed.key).toBe('second-subject')
  expect((first.props as { children: ReactElement }).children).toBe(child)
})
