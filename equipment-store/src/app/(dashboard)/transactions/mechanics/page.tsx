import { Suspense } from "react"
import type { Metadata } from "next"
import { TransactionsPage } from "@/components/pages/transactions-page"

export const metadata: Metadata = { title: "Movement · Mechanics Store" }

export default function Page() {
  return (
    <Suspense fallback={null}>
      <TransactionsPage slug="mechanics" />
    </Suspense>
  )
}
