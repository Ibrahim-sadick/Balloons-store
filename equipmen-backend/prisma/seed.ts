import "dotenv/config"
import bcrypt from "bcryptjs"
import { PrismaClient } from "@prisma/client"

const prisma = new PrismaClient()

/** The same shape the login form accepts, so a seeded account can always sign in. */
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * The seven stores the shop ships with. Their ids stay fixed so an item that
 * moves between stores keeps its asset tag; more stores can be added from
 * Settings, and the seed only keeps these seven in step.
 * This is the only seed data the company needs: assets, categories, checkouts
 * and maintenance all start empty.
 */
const stores = [
  { id: "store-balloon", name: "Balloon Store", code: "BLS", slug: "balloon" },
  { id: "store-mechanics", name: "Mechanics Store", code: "MCS", slug: "mechanics" },
  { id: "store-pilot", name: "Pilot Store", code: "PLS", slug: "pilot" },
  { id: "store-staff", name: "Staff Equipment", code: "STE", slug: "staff" },
  { id: "store-laundry", name: "Laundry Equipment", code: "LAU", slug: "laundry" },
  { id: "store-foods", name: "Foods", code: "FDS", slug: "foods" },
  { id: "store-mobile", name: "Mobile Camps", code: "MBC", slug: "mobile-camps" },
]

/**
 * Two accounts, one difference: the director may delete, the store manager may
 * not. Re-running the seed restores that split without touching a password.
 */
type SeedAccount = {
  name: string | undefined
  email: string | undefined
  password: string | undefined
  label: string
  canDelete: boolean
}

async function seedAccount(account: SeedAccount) {
  const email = (account.email ?? "").trim().toLowerCase()
  const password = account.password
  if (!email) throw new Error(`Set the ${account.label} email in .env before seeding.`)
  if (!emailPattern.test(email)) {
    throw new Error(`Set the ${account.label} email to a valid address in .env before seeding.`)
  }
  if (!password || password.length < 8) {
    throw new Error(`Set the ${account.label} password (8+ characters) in .env before seeding.`)
  }

  const name = (account.name ?? account.label).trim()
  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing) {
    await prisma.user.update({
      where: { email },
      data: { name, canDelete: account.canDelete },
    })
    console.log(`${account.label} ${email} already exists — name and delete access kept in step.`)
    return
  }

  await prisma.user.create({
    data: {
      name,
      email,
      passwordHash: await bcrypt.hash(password, 10),
      canDelete: account.canDelete,
    },
  })
  console.log(`Created ${account.label.toLowerCase()} ${email}.`)
}

async function main() {
  // Two accounts share one mailbox only by mistake, and the second pass would
  // quietly hand the manager the director's delete flag. Refuse it up front.
  const managerEmail = (process.env.SEED_ADMIN_EMAIL ?? "").trim().toLowerCase()
  const directorEmail = (process.env.SEED_DIRECTOR_EMAIL ?? "").trim().toLowerCase()
  if (managerEmail && managerEmail === directorEmail) {
    throw new Error(
      "SEED_ADMIN_EMAIL and SEED_DIRECTOR_EMAIL must be different: the director is the only account allowed to delete.",
    )
  }

  for (const store of stores) {
    await prisma.store.upsert({
      where: { id: store.id },
      update: { name: store.name, code: store.code, slug: store.slug },
      create: store,
    })
  }

  await seedAccount({
    name: process.env.SEED_ADMIN_NAME,
    email: process.env.SEED_ADMIN_EMAIL,
    password: process.env.SEED_ADMIN_PASSWORD,
    label: "Store Manager",
    canDelete: false,
  })

  await seedAccount({
    name: process.env.SEED_DIRECTOR_NAME,
    email: process.env.SEED_DIRECTOR_EMAIL,
    password: process.env.SEED_DIRECTOR_PASSWORD,
    label: "Director",
    canDelete: true,
  })

  console.log(`Stores ready: ${stores.length}.`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
