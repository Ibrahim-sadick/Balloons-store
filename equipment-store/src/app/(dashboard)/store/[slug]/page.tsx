import { Suspense } from "react"
import type { Metadata } from "next"
import { StorePage } from "@/components/pages/store-page"

export const metadata: Metadata = { title: "Store" }

// The store list lives in the API and can grow from Settings, so an unknown
// slug is resolved in the browser against the current stores instead of being
// frozen into a build-time route list.
export const instant = false

export default async function StoreRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return (
    <Suspense fallback={null}>
      <StorePage slug={slug} />
    </Suspense>
  )
}
