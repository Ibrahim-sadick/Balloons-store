import { redirect } from "next/navigation"

/**
 * Store is a group in the sidebar, not a page of its own: picking a store opens
 * that section's register. The bare path still lands somewhere useful.
 */
export default function Page() {
  redirect("/store/balloon")
}
