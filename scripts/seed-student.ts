import { getPayload } from 'payload'
import config from '../src/payload.config'

async function main(): Promise<void> {
  const email = 'student@wellfind.com'
  const password = 'student123'
  const fullName = 'Aarav Sharma'

  const payload = await getPayload({ config })

  // Find or create the user
  const existingUsers = await payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
  })

  let userId: number
  if (existingUsers.docs.length > 0) {
    userId = existingUsers.docs[0].id as number
    await payload.update({
      collection: 'users',
      id: userId,
      data: { password, role: 'student', status: 'active', fullName },
    })
    console.log(`Student user ${email} updated (id: ${userId}).`)
  } else {
    const created = await payload.create({
      collection: 'users',
      data: { email, password, role: 'student', status: 'active', fullName },
    })
    userId = created.id as number
    console.log(`Student user ${email} created (id: ${userId}).`)
  }

  console.log('✅ Student seeding complete!')
  console.log(`Email: ${email}`)
  console.log(`Password: ${password}`)
  console.log(`Role: student`)
  process.exit(0)
}

main().catch((err) => {
  console.error('Error seeding student:', err)
  process.exit(1)
})
