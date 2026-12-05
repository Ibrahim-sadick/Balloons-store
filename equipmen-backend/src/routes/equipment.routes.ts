import { Router } from "express"
import type { Condition } from "@prisma/client"
import { prisma } from "../db"
import { asyncHandler, today, toDate } from "../http"
import { badRequest, conflict, notFound } from "../errors"
import {
  arrivalSchema,
  createEquipmentSchema,
  importSchema,
  parseBody,
  updateEquipmentSchema,
  type ImportRow,
} from "../validation"
import { requireAuth, requireDeleteAccess } from "../auth"
import {
  lockEquipment,
  nextSequence,
  recordActivity,
  stockFor,
  summarise,
  type Db,
} from "../stock"
import { toEquipmentDto } from "../dto"
import { listEquipment } from "../register"
import { tidyLabel } from "../text"

export const equipmentRouter = Router()
equipmentRouter.use(requireAuth)

const CONDITIONS: Condition[] = ["New", "Excellent", "Good", "Fair", "Poor", "Damaged"]

/**
 * An item is filed under a store that exists rather than under a name typed at
 * the time: a free-text store would quietly split the stock across "Mechanics"
 * and "Mechanics store". New stores are added in Settings.
 */
async function resolveStore(db: Db, input: { storeId?: string; storeName?: string }) {
  if (input.storeId) {
    const found = await db.store.findUnique({ where: { id: input.storeId } })
    if (found) return found
  }
  const name = input.storeName?.trim().toLowerCase()
  if (name) {
    // Seven rows, so an exact name or slug match is cheaper than a query per row
    // and does not depend on the column collation.
    const stores = await db.store.findMany()
    const match = stores.find(
      (store) => store.name.toLowerCase() === name || store.slug.toLowerCase() === name,
    )
    if (match) return match
  }
  throw badRequest("Choose the store this item belongs to.")
}

/** An optional shelf label; an empty or missing id files the item uncategorised. */
async function resolveCategory(db: Db, categoryId: string | null | undefined) {
  const id = categoryId?.trim()
  if (!id) return null
  const found = await db.category.findUnique({ where: { id } })
  if (!found) throw badRequest("That category no longer exists. Pick another one.")
  return found.id
}

async function uniqueSerial(db: Db, serial: string | undefined, ignoreId?: string) {
  const value = serial?.trim()
  if (!value) return null
  const clash = await db.equipment.findFirst({
    where: { serialNumber: value, ...(ignoreId ? { NOT: { id: ignoreId } } : {}) },
  })
  if (clash) throw conflict(`Serial ${value} is already on the register.`)
  return value
}

type PreparedImportRow = {
  line: number
  name: string
  quantity: number
  unit: string
  serial: string
  storeName: string
  manufacturer: string
  model: string
  condition: Condition
  acquiredOn: string
  notes: string
}

/**
 * Everything that can be judged without touching the database. Runs before the
 * write so a bad file reports every problem with its line number instead of
 * rolling back halfway through.
 */
function prepareImport(rows: ImportRow[]): {
  accepted: PreparedImportRow[]
  skipped: { line: number; message: string }[]
} {
  const accepted: PreparedImportRow[] = []
  const skipped: { line: number; message: string }[] = []
  const serialLines = new Map<string, number>()

  for (const row of rows) {
    const quantity = row.quantity.trim() ? Number(row.quantity) : 1

    if (!row.name) {
      skipped.push({ line: row.line, message: "Name is required." })
      continue
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      skipped.push({
        line: row.line,
        message: "Number must be a whole number such as 5, 10, or 50.",
      })
      continue
    }
    if (!row.storeName) {
      skipped.push({ line: row.line, message: "Choose the store this item belongs to." })
      continue
    }

    const serial = row.serialNumber.trim()
    if (serial) {
      const earlier = serialLines.get(serial.toLowerCase())
      if (earlier !== undefined) {
        skipped.push({
          line: row.line,
          message: `Serial ${serial} already appears on line ${earlier} of this file.`,
        })
        continue
      }
      serialLines.set(serial.toLowerCase(), row.line)
    }

    // A row dated after today would file equipment the store has not received
    // yet, so it is reported back with its line number instead of being stored.
    const acquiredOn = /^\d{4}-\d{2}-\d{2}$/.test(row.acquiredOn) ? row.acquiredOn : today()
    if (acquiredOn > today()) {
      skipped.push({ line: row.line, message: "The acquired date cannot be later than today." })
      continue
    }

    accepted.push({
      line: row.line,
      name: tidyLabel(row.name),
      quantity,
      unit: row.unit.trim() || "pcs",
      serial,
      storeName: row.storeName,
      manufacturer: row.manufacturer ? tidyLabel(row.manufacturer) : "",
      model: row.model,
      condition:
        CONDITIONS.find((entry) => entry.toLowerCase() === row.condition.toLowerCase()) ?? "Good",
      acquiredOn,
      notes: row.notes,
    })
  }

  return { accepted, skipped }
}

equipmentRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json({ ok: true, equipment: await listEquipment(prisma, String(req.query.q ?? "")) })
  }),
)

equipmentRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = parseBody(createEquipmentSchema, req.body)
    const actor = req.user!

    const created = await prisma.$transaction(async (tx) => {
      const store = await resolveStore(tx, input)
      const categoryId = await resolveCategory(tx, input.categoryId)
      const serial = await uniqueSerial(tx, input.serialNumber)
      const assetTag = `BLN-${await nextSequence(tx, "assetTag", 10000)}`

      const item = await tx.equipment.create({
        data: {
          assetTag,
          name: input.name,
          storeId: store.id,
          categoryId,
          serialNumber: serial,
          manufacturer: input.manufacturer?.trim() || null,
          model: input.model?.trim() || null,
          condition: input.condition,
          acquiredOn: toDate(input.acquiredOn || today()),
          notes: input.notes?.trim() ?? "",
          quantity: input.quantity,
          unit: input.unit,
        },
      })

      await recordActivity(tx, {
        actorId: actor.id,
        actorName: actor.name,
        summary: `Added ${item.quantity} ${item.unit} of ${item.name} to ${store.name} as ${item.assetTag}.`,
        equipmentId: item.id,
      })

      return item
    })

    res.status(201).json({
      ok: true,
      equipment: toEquipmentDto(created, summarise(created.quantity, 0, 0)),
    })
  }),
)

equipmentRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = req.params.id
    const patch = parseBody(updateEquipmentSchema, req.body)
    const actor = req.user!

    const updated = await prisma.$transaction(async (tx) => {
      const locked = await lockEquipment(tx, id)
      const existing = await tx.equipment.findUniqueOrThrow({ where: { id } })

      if (patch.quantity !== undefined) {
        const stock = await stockFor(tx, id, locked.quantity)
        if (patch.quantity < stock.issued + stock.maintenance) {
          throw badRequest(
            "The number cannot be lower than the units that are issued or in maintenance.",
          )
        }
      }

      if (patch.storeId) {
        const store = await tx.store.findUnique({ where: { id: patch.storeId } })
        if (!store) throw notFound("That store no longer exists.")
      }

      const categoryId =
        patch.categoryId !== undefined ? await resolveCategory(tx, patch.categoryId) : undefined

      const serial =
        patch.serialNumber !== undefined ? await uniqueSerial(tx, patch.serialNumber, id) : undefined

      const item = await tx.equipment.update({
        where: { id },
        data: {
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.storeId !== undefined ? { storeId: patch.storeId } : {}),
          ...(categoryId !== undefined ? { categoryId } : {}),
          ...(serial !== undefined ? { serialNumber: serial } : {}),
          ...(patch.manufacturer !== undefined
            ? { manufacturer: patch.manufacturer.trim() || null }
            : {}),
          ...(patch.model !== undefined ? { model: patch.model.trim() || null } : {}),
          ...(patch.condition !== undefined ? { condition: patch.condition } : {}),
          ...(patch.acquiredOn !== undefined ? { acquiredOn: toDate(patch.acquiredOn) } : {}),
          ...(patch.notes !== undefined ? { notes: patch.notes.trim() } : {}),
          ...(patch.quantity !== undefined ? { quantity: patch.quantity } : {}),
          ...(patch.unit !== undefined ? { unit: patch.unit } : {}),
        },
      })

      await recordActivity(tx, {
        actorId: actor.id,
        actorName: actor.name,
        summary: `Updated the record for ${existing.assetTag}.`,
        equipmentId: item.id,
      })

      const stock = await stockFor(tx, item.id, item.quantity)
      return { item, stock }
    })

    res.json({ ok: true, equipment: toEquipmentDto(updated.item, updated.stock) })
  }),
)

/**
 * New stock arriving. Foods never come back as a check-in — they are used up —
 * so more of the same line is booked in here. The units are added to the line
 * and the arrival is written to the activity trail with its own date.
 */
equipmentRouter.post(
  "/:id/arrival",
  asyncHandler(async (req, res) => {
    const id = String(req.params.id)
    const input = parseBody(arrivalSchema, req.body)
    const actor = req.user!

    const updated = await prisma.$transaction(async (tx) => {
      await lockEquipment(tx, id)
      const item = await tx.equipment.update({
        where: { id },
        data: { quantity: { increment: input.quantity } },
        include: { store: true },
      })

      const note = input.notes?.trim()
      await recordActivity(tx, {
        actorId: actor.id,
        actorName: actor.name,
        summary: `Received ${input.quantity} ${item.unit} of ${item.name} in ${item.store.name} on ${input.arrivedOn}.${note ? ` ${note}` : ""}`,
        equipmentId: item.id,
      })

      const stock = await stockFor(tx, item.id, item.quantity)
      return { item, stock }
    })

    res.status(201).json({ ok: true, equipment: toEquipmentDto(updated.item, updated.stock) })
  }),
)

equipmentRouter.post(
  "/import",
  asyncHandler(async (req, res) => {
    const { rows } = parseBody(importSchema, req.body)
    const actor = req.user!
    const { accepted: candidates, skipped } = prepareImport(rows)

    // One lookup for the whole file instead of one query per row.
    const serials = candidates.map((row) => row.serial).filter(Boolean)
    const onRegister = new Set<string>()
    if (serials.length > 0) {
      const existing = await prisma.equipment.findMany({
        where: { serialNumber: { in: serials } },
        select: { serialNumber: true },
      })
      for (const item of existing) {
        if (item.serialNumber) onRegister.add(item.serialNumber.toLowerCase())
      }
    }

    // Store names come from the stores in Settings, so an unknown one is
    // reported against its line instead of aborting the whole file halfway through.
    const stores = await prisma.store.findMany()
    const storeIds = new Map<string, string>()
    for (const store of stores) {
      storeIds.set(store.name.toLowerCase(), store.id)
      storeIds.set(store.slug.toLowerCase(), store.id)
    }

    const accepted = candidates.filter((row) => {
      if (row.serial && onRegister.has(row.serial.toLowerCase())) {
        skipped.push({
          line: row.line,
          message: `Serial ${row.serial} is already on the register.`,
        })
        return false
      }
      if (!storeIds.has(row.storeName.trim().toLowerCase())) {
        skipped.push({
          line: row.line,
          message: `"${row.storeName}" is not one of the stores. Use the exact store name, or add the store in Settings first.`,
        })
        return false
      }
      return true
    })
    skipped.sort((left, right) => left.line - right.line)

    await prisma.$transaction(
      async (tx) => {
        for (const row of accepted) {
          const storeId = storeIds.get(row.storeName.trim().toLowerCase())!
          const assetTag = `BLN-${await nextSequence(tx, "assetTag", 10000)}`
          await tx.equipment.create({
            data: {
              assetTag,
              name: row.name,
              storeId,
              serialNumber: row.serial || null,
              manufacturer: row.manufacturer || null,
              model: row.model || null,
              condition: row.condition,
              acquiredOn: toDate(row.acquiredOn),
              notes: row.notes,
              quantity: row.quantity,
              unit: row.unit,
            },
          })
        }

        if (accepted.length > 0) {
          // Counted in items, not in units: one file can hold kilos, litres and
          // pieces, and those are never added together.
          const registerCount = await tx.equipment.count()
          await recordActivity(tx, {
            actorId: actor.id,
            actorName: actor.name,
            summary: `Uploaded ${accepted.length} item${accepted.length === 1 ? "" : "s"} from CSV. The register now has ${registerCount}.`,
          })
        }
      },
      // A 500-row file issues a few statements per row; the 5 s default is far too tight.
      { maxWait: 10_000, timeout: 120_000 },
    )

    const registerCount = await prisma.equipment.count()

    res.json({
      ok: true,
      added: accepted.length,
      total: registerCount,
      skipped,
    })
  }),
)

/**
 * Removing an asset takes its movements and repair logs with it: a check-out
 * row cannot outlive the item it points at. The counts are returned so the
 * screen can say exactly what went, and the operator has confirmed it in the
 * dialog before the request is ever sent.
 */
equipmentRouter.delete(
  "/:id",
  requireDeleteAccess,
  asyncHandler(async (req, res) => {
    const actor = req.user!
    const id = String(req.params.id)

    const removed = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM equipment WHERE id = ${id} FOR UPDATE
      `
      if (!locked[0]) throw notFound("That asset is no longer in the register.")

      const item = await tx.equipment.findUniqueOrThrow({ where: { id } })
      const [checkins, checkouts, repairs] = await Promise.all([
        tx.checkReturn.count({ where: { checkout: { equipmentId: item.id } } }),
        tx.checkout.count({ where: { equipmentId: item.id } }),
        tx.maintenanceLog.count({ where: { equipmentId: item.id } }),
      ])

      await tx.checkReturn.deleteMany({ where: { checkout: { equipmentId: item.id } } })
      await tx.checkout.deleteMany({ where: { equipmentId: item.id } })
      await tx.maintenanceLog.deleteMany({ where: { equipmentId: item.id } })
      await tx.equipment.delete({ where: { id: item.id } })

      await recordActivity(tx, {
        actorId: actor.id,
        actorName: actor.name,
        summary: `Deleted ${item.assetTag} ${item.name} with ${checkouts} check-out${checkouts === 1 ? "" : "s"}, ${checkins} check-in${checkins === 1 ? "" : "s"} and ${repairs} repair log${repairs === 1 ? "" : "s"}.`,
        equipmentId: null,
      })

      return { assetTag: item.assetTag, name: item.name, units: item.quantity, checkouts, checkins, repairs }
    })

    res.json({ ok: true, removed })
  }),
)
