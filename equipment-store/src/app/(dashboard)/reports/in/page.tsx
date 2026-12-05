import type { Metadata } from "next"
import { ReportsPage } from "@/components/pages/reports-page"

export const metadata: Metadata = { title: "Reports · Check in" }

export default function Page() {
  return <ReportsPage tab="in" />
}
