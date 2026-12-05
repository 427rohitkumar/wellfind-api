import { describe, expect, it } from 'vitest'

import { canAccessRequest, levelOf } from '@/lib/permissions'

const manager = { role: 'assessment_manager', roles: ['assessment_manager'] }
const managerWhoTeaches = { role: 'teacher', roles: ['teacher', 'assessment_manager'] }

const assign = (activeRole: string) =>
  new Request('http://localhost/api/admin/enquiry-tests/assign', { method: 'POST', headers: { 'X-Active-Role': activeRole } })

describe('assigning tests as an Assessment Manager', () => {
  it('stays read-only without a teacher role', () => {
    expect(levelOf(manager, 'tests')).toBe('read')
    expect(canAccessRequest(manager, assign('assessment_manager'))).toBe(false)
  })

  it('is allowed when the user also teaches', () => {
    expect(levelOf(managerWhoTeaches, 'tests', 'assessment_manager')).toBe('write')
    expect(canAccessRequest(managerWhoTeaches, assign('assessment_manager'))).toBe(true)
  })

  it('gives nothing while acting as teacher', () => {
    expect(canAccessRequest(managerWhoTeaches, assign('teacher'))).toBe(false)
  })
})
