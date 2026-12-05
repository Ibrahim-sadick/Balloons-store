import type { Store } from "@/lib/types"

/**
 * The seven stores the shop ships with, in the order the sidebar lists them.
 * Their rows are seeded with the schema; the Settings page can add more, and
 * `orderedStores` appends those after the seeded ones.
 */
export const STORE_SECTIONS = [
  { slug: "balloon", label: "Balloon Store" },
  { slug: "mechanics", label: "Mechanics Store" },
  { slug: "pilot", label: "Pilot Store" },
  { slug: "staff", label: "Staff Equipment" },
  { slug: "laundry", label: "Laundry Equipment" },
  { slug: "foods", label: "Foods" },
  { slug: "mobile-camps", label: "Mobile Camps" },
] as const

export type StoreSlug = (typeof STORE_SECTIONS)[number]["slug"]

export type StoreLink = { slug: string; label: string }

/**
 * Navigation and headings read stores from the API, so one added in Settings
 * appears everywhere. Until the first snapshot answers, the seeded seven keep
 * the menu recognisable instead of empty.
 */
export function orderedStores(stores: Store[]): StoreLink[] {
  const seeded = STORE_SECTIONS.map((entry) => ({
    slug: entry.slug,
    label: stores.find((store) => store.slug === entry.slug)?.name ?? entry.label,
  }))
  const extras = stores
    .filter((store) => !STORE_SECTIONS.some((entry) => entry.slug === store.slug))
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((store) => ({ slug: store.slug, label: store.name }))
  return [...seeded, ...extras]
}

/** The title of a store page, falling back to the raw path segment. */
export function storeLabel(slug: string): string {
  return STORE_SECTIONS.find((store) => store.slug === slug)?.label ?? slug
}

/**
 * Foods are consumed, so nothing ever comes back to be checked in: the store
 * only sends stock out and books more of it in as a new arrival. Every other
 * store lends equipment out and takes it back.
 */
const ARRIVAL_ONLY_SLUGS = ["foods"]

export function usesArrivals(slug: string | undefined): boolean {
  return slug !== undefined && ARRIVAL_ONLY_SLUGS.includes(slug)
}

/**
 * What each store counts its stock in. Balloons in sets and cylinders, food in
 * kilos and cartons, laundry in pieces and sets — a single shared list would
 * offer litres for a helmet. The field stays free text; these are suggestions.
 */
const STORE_UNITS: Record<StoreSlug, string[]> = {
  balloon: ["pcs", "sets", "cylinders", "metres", "rolls", "litres", "bags"],
  mechanics: ["pcs", "sets", "boxes", "pairs", "litres", "kilos", "rolls"],
  pilot: ["pcs", "sets", "pairs", "kits"],
  staff: ["pcs", "sets", "pairs"],
  laundry: ["pcs", "sets", "pairs"],
  foods: ["kilos", "litres", "packs", "cartons", "sacks", "bottles", "trays", "dozens"],
  "mobile-camps": ["pcs", "sets", "tents", "beds", "mattresses", "chairs", "tables", "pairs"],
}

/** The units every store may legitimately use, whatever it keeps on the shelf. */
export const BASE_UNITS = ["pcs", "units", "pairs", "sets"]

/**
 * Unit suggestions for one store, with whatever that store has already been
 * counted in folded in, so an operator sees the house convention next to the
 * suggested ones.
 */
export function unitSuggestions(slug: string | undefined, used: string[] = []): string[] {
  const known = STORE_UNITS[slug as StoreSlug] ?? []
  const merged = [...known, ...BASE_UNITS, ...used.map((unit) => unit.trim()).filter(Boolean)]
  return [...new Set(merged)]
}

