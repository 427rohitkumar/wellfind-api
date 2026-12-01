import { beforeAll, describe, expect, it } from 'vitest'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { GET as overviewGet } from '@/app/api/business-finance/overview/route'
import { POST as expensePost } from '@/app/api/business-finance/expenses/route'
import { PATCH as settingsPatch } from '@/app/api/business-finance/settings/route'
import { validateCommissionPolicy } from '@/services/finance/commissionEngine'
import { toPaise } from '@/services/finance/money'

describe('Business Finance Integration', () => {
  let payload: Payload

  beforeAll(async () => {
    payload = await getPayload({ config })
  })

  it('rejects unauthenticated requests to /api/business-finance/overview with 401', async () => {
    const res = await overviewGet(new Request('http://localhost:3004/api/business-finance/overview'))
    expect(res.status).toBe(401)
  })

  it('rejects unauthenticated requests to /api/business-finance/expenses and /settings with 401', async () => {
    const r1 = await expensePost(
      new Request('http://localhost:3004/api/business-finance/expenses', {
        method: 'POST',
        body: JSON.stringify({ title: 'VPS', category: 'Infrastructure', subcategory: 'VPS / Server', amount: 1000 }),
      }),
    )
    const r2 = await settingsPatch(
      new Request('http://localhost:3004/api/business-finance/settings', {
        method: 'PATCH',
        body: JSON.stringify({ defaultCommissionPercent: 18 }),
      }),
    )
    expect(r1.status).toBe(401)
    expect(r2.status).toBe(401)
  })

  it('enforces 5%-25% commission policy unless super_admin override with reason is provided', async () => {
    await expect(
      validateCommissionPolicy(payload, toPaise(4500), toPaise(4400)), // 2.22%
    ).rejects.toThrow()

    const ok = await validateCommissionPolicy(payload, toPaise(4500), toPaise(4000)) // 11.11%
    expect(ok.commissionPercent).toBe(11.11)

    const overridden = await validateCommissionPolicy(payload, toPaise(4500), toPaise(4400), {
      overrideApproved: true,
      overrideReason: 'Introductory promotional discount approved by director',
      isSuperAdmin: true,
    })
    expect(overridden.outOfRange).toBe(true)
  })
})
