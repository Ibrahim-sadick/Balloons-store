import type { Metadata } from "next"
import { ReportsPage } from "@/components/pages/reports-page"

export const metadata: Metadata = { title: "Reports · Check out" }

export default function Page() {
  return <ReportsPage tab="out" />
}
