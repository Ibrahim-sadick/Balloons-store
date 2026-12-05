import { Suspense } from "react"
import type { Metadata } from "next"
import { StorePage } from "@/components/pages/store-page"

export const metadata: Metadata = { title: "Pilot Store" }

export default function Page() {
  return (
    <Suspense fallback={null}>
      <StorePage slug="pilot" />
    </Suspense>
  )
}
