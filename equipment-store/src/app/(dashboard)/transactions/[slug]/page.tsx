import { Suspense } from "react"
import type { Metadata } from "next"
import { TransactionsPage } from "@/components/pages/transactions-page"

export const metadata: Metadata = { title: "Movement" }

// A store added in Settings gets its own movement page from this route; the
// store is looked up in the browser from the latest snapshot.
export const instant = false

export default async function StoreMovementRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return (
    <Suspense fallback={null}>
      <TransactionsPage slug={slug} />
    </Suspense>
  )
}
