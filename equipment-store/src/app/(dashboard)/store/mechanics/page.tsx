import { Suspense } from "react"
import type { Metadata } from "next"
import { StorePage } from "@/components/pages/store-page"

export const metadata: Metadata = { title: "Mechanics Store" }

export default function Page() {
  return (
    <Suspense fallback={null}>
      <StorePage slug="mechanics" />
    </Suspense>
  )
}
