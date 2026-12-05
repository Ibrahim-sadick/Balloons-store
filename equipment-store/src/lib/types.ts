function localDate(now: Date) {
  const offset = now.getTimezoneOffset()
  return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10)
}

/**
 * The real calendar date. Drives defaults, overdue checks and printed receipts.
 * Read on every call, not stored at module load, so a tab left open overnight
 * does not keep using yesterday.
 */
export function storeToday(): string {
  return localDate(new Date())
}

export type EquipmentStatus = "available" | "checked_out" | "maintenance"
export type Condition = "New" | "Excellent" | "Good" | "Fair" | "Poor" | "Damaged"
export type MaintenanceStatus = "scheduled" | "in_progress" | "completed"
export type MaintenanceType = "Inspection" | "Calibration" | "Repair" | "Service" | "Gas refill"

export type Equipment = {
  id: string
  assetTag: string
  name: string
  status: EquipmentStatus
  storeId: string
  categoryId: string | null
  serialNumber: string
  manufacturer: string
  model: string
  condition: Condition
  acquiredOn: string
  expectedReturn: string | null
  notes: string
  quantity: number
  unit: string
  maintenanceQty: number
}

export type Transaction = {
  id: string
  equipmentId: string
  issuedTo: string
  issuedBy: string
  issuedOn: string
  expectedReturn: string
  returnedOn: string | null
  conditionOut: Condition
  conditionIn: Condition | null
  returnedBy: string | null
  notes: string
  damageNoted: boolean
  quantity: number
}

export type MaintenanceLog = {
  id: string
  equipmentId: string
  type: MaintenanceType
  status: MaintenanceStatus
  openedOn: string
  completedOn: string | null
  technician: string
  notes: string
  quantity: number
}

export type ActivityEvent = {
  id: string
  at: string
  actor: string
  summary: string
  equipmentId: string | null
}

export type StaffUser = {
  id: string
  name: string
  email: string
  /** Only the director's account is handed this; every other sign-in runs the store without it. */
  canDelete: boolean
}

/** One of the stores every item is filed under; more can be added in Settings. */
export type Store = {
  id: string
  name: string
  code: string
  slug: string
}

/** Optional shelf label managed in Settings; an item may have none. */
export type Category = {
  id: string
  name: string
}

export type Result = { ok: true } | { ok: false; message: string; denied?: boolean }
