/**
 * The reports, in the order the sidebar and the report picker offer them.
 * "everything" is the generalised quick report: one item per row, every store
 * mixed together and named in its own column.
 */
export const REPORT_SECTIONS = [
  { slug: "available", label: "Available" },
  { slug: "in", label: "Check in" },
  { slug: "out", label: "Check out" },
  { slug: "maintenance", label: "Maintenance" },
  { slug: "everything", label: "Everything" },
] as const

export type ReportSlug = (typeof REPORT_SECTIONS)[number]["slug"]

/** The name of a report, read from its URL segment. */
export function reportLabel(slug: string): string {
  return REPORT_SECTIONS.find((report) => report.slug === slug)?.label ?? slug
}
