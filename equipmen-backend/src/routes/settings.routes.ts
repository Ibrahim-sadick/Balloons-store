import { Router } from "express"
import { prisma } from "../db"
import { asyncHandler } from "../http"
import { requireAuth } from "../auth"
import { conflict } from "../errors"
import { toCategoryDto, toStoreDto, toUserDto } from "../dto"
import { createCategorySchema, createStoreSchema, parseBody } from "../validation"
import { tidyLabel } from "../text"

export const settingsRouter = Router()
settingsRouter.use(requireAuth)

settingsRouter.get(
  "/users",
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({ orderBy: { name: "asc" } })
    res.json({ ok: true, users: users.map(toUserDto) })
  }),
)

settingsRouter.get(
  "/stores",
  asyncHandler(async (_req, res) => {
    const stores = await prisma.store.findMany({ orderBy: { name: "asc" } })
    res.json({ ok: true, stores: stores.map(toStoreDto) })
  }),
)

/**
 * A URL-safe slug is generated here, never typed by the operator: the sidebar,
 * store pages and movement pages all address a store by this one segment.
 */
function slugify(name: string) {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "store"
  )
}

// "item" is already a route under /store, so a store slug may not take it.
const RESERVED_SLUGS = new Set(["item"])

async function uniqueSlug(name: string) {
  const base = slugify(name)
  const taken = new Set(
    (await prisma.store.findMany({ select: { slug: true } })).map((store) => store.slug),
  )
  let candidate = base
  let suffix = 2
  while (taken.has(candidate) || RESERVED_SLUGS.has(candidate)) {
    candidate = `${base}-${suffix}`
    suffix += 1
  }
  return candidate
}

/** Adds a store location; every page that lists stores picks it up on reload. */
settingsRouter.post(
  "/stores",
  asyncHandler(async (req, res) => {
    const input = parseBody(createStoreSchema, req.body)
    const name = tidyLabel(input.name)
    const code = input.code.trim().toUpperCase()

    const clash = await prisma.store.findFirst({
      where: { OR: [{ name }, { code }] },
    })
    if (clash) {
      throw conflict(
        clash.name.toLowerCase() === name.toLowerCase()
          ? `A store named ${name} already exists.`
          : `The code ${code} is already used by ${clash.name}.`,
      )
    }

    const store = await prisma.store.create({
      data: { name, code, slug: await uniqueSlug(name) },
    })
    res.status(201).json({ ok: true, store: toStoreDto(store) })
  }),
)

settingsRouter.get(
  "/categories",
  asyncHandler(async (_req, res) => {
    const categories = await prisma.category.findMany({ orderBy: { name: "asc" } })
    res.json({ ok: true, categories: categories.map(toCategoryDto) })
  }),
)

/** Adds a shelf label; an item picks it up from the category list. */
settingsRouter.post(
  "/categories",
  asyncHandler(async (req, res) => {
    const input = parseBody(createCategorySchema, req.body)
    const name = tidyLabel(input.name)

    const clash = await prisma.category.findFirst({ where: { name } })
    if (clash) throw conflict(`A category named ${name} already exists.`)

    const category = await prisma.category.create({ data: { name } })
    res.status(201).json({ ok: true, category: toCategoryDto(category) })
  }),
)
