import { Suspense } from "react"
import type { Metadata } from "next"
import { StorePage } from "@/components/pages/store-page"

export const metadata: Metadata = { title: "Laundry Equipment" }

export default function Page() {
  return (
    <Suspense fallback={null}>
      <StorePage slug="laundry" />
    </Suspense>
  )
}
