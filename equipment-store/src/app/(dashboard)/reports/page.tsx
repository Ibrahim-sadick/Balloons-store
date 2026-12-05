import { redirect } from "next/navigation"
import type { Metadata } from "next"

export const metadata: Metadata = { title: "Reports" }

/** The section has no report of its own: it opens on the first one. */
export default function Page() {
  redirect("/reports/available")
}
