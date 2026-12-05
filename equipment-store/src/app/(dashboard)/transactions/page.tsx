import { redirect } from "next/navigation"
import type { Metadata } from "next"

export const metadata: Metadata = { title: "Movement" }

/** The page has no all-stores view: it opens on the first store's register. */
export default function Page() {
  redirect("/transactions/balloon")
}
