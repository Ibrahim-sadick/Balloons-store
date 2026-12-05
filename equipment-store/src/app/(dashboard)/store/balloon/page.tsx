import { Suspense } from "react"
import type { Metadata } from "next"
import { StorePage } from "@/components/pages/store-page"

export const metadata: Metadata = { title: "Balloon Store" }

export default function Page() {
  return (
    <Suspense fallback={null}>
      <StorePage slug="balloon" />
    </Suspense>
  )
}
