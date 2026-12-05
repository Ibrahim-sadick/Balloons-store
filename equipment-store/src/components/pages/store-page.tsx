"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
  ArrowLeftRight,
  Package,
  PackagePlus,
  Plus,
  Printer,
  QrCode,
  Upload,
  Wrench,
} from "lucide-react"
import { DateField, EmeraldButton, PillButton, FilterSelect, PageIntro, Panel } from "@/components/controls"
import { EmptyState } from "@/components/empty-state"
import {
  AddEquipmentDialog,
  ArrivalDialog,
  EditEquipmentDialog,
  PrintTagDialog,
} from "@/components/dialogs/equipment-dialogs"
import { ConditionBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { downloadCsv, equipmentRowsFromCsv } from "@/lib/csv"
import { equipmentReceiptHtml, printThermalReceipt } from "@/lib/receipt"
import { countsFor, statusFor } from "@/lib/stock"
import { storeLabel, usesArrivals } from "@/lib/stores"
import { useEquipmentSearch } from "@/components/layout/header"
import { useStore } from "@/lib/store"
import { useSyncedState } from "@/hooks/use-synced-state"
import type { Equipment } from "@/lib/types"

const COLUMNS = [
  "Item",
  "Category",
  "Quantity",
  "Available",
  "Issued",
  "Returned",
  "Maintenance",
  "Condition",
  "Notes",
  "Actions",
]

/**
 * The register of one store. Every item belongs to exactly one of the seven
 * sections, so this table never mixes the pilot's kit in with the kitchen's.
 */
export function StorePage({ slug }: { slug: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { equipment, stores, categories, transactions, maintenance, importEquipment } = useStore()
  const { query: headerQuery } = useEquipmentSearch()
  const [query, setQuery] = useSyncedState(searchParams.get("q") ?? "")
  const [nameFilter, setNameFilter] = React.useState("all")
  const [categoryFilter, setCategoryFilter] = React.useState("all")
  const [status, setStatus] = useSyncedState(
    searchParams.get("status") === "available" ||
      searchParams.get("status") === "checked_out" ||
      searchParams.get("status") === "maintenance"
      ? String(searchParams.get("status"))
      : "all",
  )
  const [acquiredBy, setAcquiredBy] = React.useState("")
  const [addOpen, setAddOpen] = useSyncedState(searchParams.get("add") === "1")
  const [arrivalOpen, setArrivalOpen] = React.useState(false)
  const [editing, setEditing] = React.useState<Equipment | null>(null)
  const [tagging, setTagging] = React.useState<Equipment | null>(null)
  const [uploadNote, setUploadNote] = React.useState("")
  const fileRef = React.useRef<HTMLInputElement>(null)

  // The section's own store, resolved from the seven the API holds. A slug no
  // store answers to leaves the table empty instead of showing everything.
  const pageStore = stores.find((entry) => entry.slug === slug)
  const storeId = pageStore?.id ?? "none"
  const base = equipment.filter((item) => item.storeId === storeId)
  const arrivalSection = usesArrivals(slug)
  const categoryName = (item: Equipment) =>
    categories.find((category) => category.id === item.categoryId)?.name ?? "—"

  // The picker offers the categories this store actually uses, plus an
  // "Uncategorised" entry; empty labels are left out.
  const usedCategories = categories.filter((category) =>
    base.some((item) => item.categoryId === category.id),
  )
  const hasUncategorised = base.some((item) => !item.categoryId)

  const rows = base
    .filter((item) => {
      const counts = countsFor(item, transactions, maintenance)
      const haystack = [
        item.name,
        item.assetTag,
        item.serialNumber,
        item.manufacturer,
        item.model,
        item.notes,
        item.unit,
        categoryName(item),
      ]
        .join(" ")
        .toLowerCase()
      const activeQuery = headerQuery.trim() || query.trim()
      if (activeQuery && !haystack.includes(activeQuery.toLowerCase())) return false
      if (nameFilter !== "all" && item.name.trim().toLowerCase() !== nameFilter) return false
      if (categoryFilter === "uncategorised" && item.categoryId) return false
      if (categoryFilter !== "all" && categoryFilter !== "uncategorised" && item.categoryId !== categoryFilter) return false
      if (status === "available" && counts.available < 1) return false
      if (status === "checked_out" && counts.issued < 1) return false
      if (status === "maintenance" && counts.maintenance < 1) return false
      if (acquiredBy && item.acquiredOn > acquiredBy) return false
      return true
    })
    .sort(
      (left, right) =>
        left.name.localeCompare(right.name) || left.assetTag.localeCompare(right.assetTag),
    )

  const equipmentNames = [
    ...new Map(base.map((item) => [item.name.trim().toLowerCase(), item.name.trim()] as const)).entries(),
  ]
    .filter(([value]) => value)
    .sort((left, right) => left[1].localeCompare(right[1]))

  // Stock is summed unit by unit: kilos, litres and pieces are never added into
  // one figure, because a shop that holds both cannot say how many it has.
  const unitTotals = [
    ...rows
      .reduce((byUnit, item) => {
        const unit = item.unit.trim() || "units"
        byUnit.set(unit, (byUnit.get(unit) ?? 0) + item.quantity)
        return byUnit
      }, new Map<string, number>())
      .entries(),
  ]
    .sort((left, right) => left[0].localeCompare(right[0]))
    .map(([unit, quantity]) => `${quantity} ${unit}`)
    .join(" · ")
  const heading = pageStore?.name ?? storeLabel(slug)

  const resetFilters = () => {
    setQuery("")
    setNameFilter("all")
    setCategoryFilter("all")
    setStatus("all")
    setAcquiredBy("")
  }

  return (
    <div>
      <PageIntro
        title={heading}
        description={`Everything filed under ${heading}. New stock added here counts as available straight away.`}
      />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect
            value={equipmentNames.some(([value]) => value === nameFilter) ? nameFilter : "all"}
            onChange={setNameFilter}
            options={[
              { value: "all", label: "All items" },
              ...equipmentNames.map(([value, label]) => ({ value, label })),
            ]}
          />
          <FilterSelect
            value={status}
            onChange={setStatus}
            options={[
              { value: "all", label: "All statuses" },
              { value: "available", label: "Available" },
              { value: "checked_out", label: "Checked out" },
              { value: "maintenance", label: "Maintenance" },
            ]}
          />
          <FilterSelect
            value={categoryFilter}
            onChange={setCategoryFilter}
            options={[
              { value: "all", label: "All categories" },
              ...usedCategories.map((category) => ({ value: category.id, label: category.name })),
              ...(hasUncategorised ? [{ value: "uncategorised", label: "Uncategorised" }] : []),
            ]}
          />
          <DateField value={acquiredBy} onChange={setAcquiredBy} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <EmeraldButton
            onClick={() =>
              downloadCsv(
                `${slug}-template.csv`,
                ["Name", "Quantity", "Unit", "Store", "Manufacturer", "Model", "Condition", "Received", "Serial number", "Notes"],
                [],
              )
            }
          >
            CSV template
          </EmeraldButton>
          <EmeraldButton onClick={() => fileRef.current?.click()}>
            <Upload className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            Upload CSV
          </EmeraldButton>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ""
              if (!file) return
              void file.text().then(async (text) => {
                // A file dropped on a section page belongs to that store, so a
                // row that leaves the store column empty is filed here rather
                // than being skipped for want of a name.
                const rowsFromFile = equipmentRowsFromCsv(text).map((row) => ({
                  ...row,
                  storeName: row.storeName || pageStore?.name || "",
                }))
                const result = await importEquipment(rowsFromFile)
                const skipped = result.skipped.filter((item) => item.line > 0)
                const problem = result.skipped.find((item) => item.line === 0)?.message
                if (problem && result.added === 0) {
                  setUploadNote(problem)
                  return
                }
                const skipText = skipped.length
                  ? ` ${skipped.length} row${skipped.length === 1 ? "" : "s"} skipped${skipped[0] ? `: line ${skipped[0].line}, ${skipped[0].message}` : ""}.`
                  : ""
                setUploadNote(
                  `Added ${result.added} item${result.added === 1 ? "" : "s"}. The register now has ${result.total}.${skipText}`,
                )
                resetFilters()
              })
            }}
          />
          {/* Check-in and check-out open on this store, so the operator never
              picks through another shelf's items to find the one in hand. A
              store that only ever sends stock out is worded for that alone. */}
          <Link
            href={`/transactions/${slug}`}
            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-[10px] leading-none font-normal whitespace-nowrap text-slate-600 shadow-2xs hover:bg-slate-50 hover:text-slate-900"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            {arrivalSection ? "Check out" : "Movement"}
          </Link>
          {arrivalSection ? (
            <EmeraldButton onClick={() => setArrivalOpen(true)}>
              <PackagePlus className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              New arrival
            </EmeraldButton>
          ) : null}
          <EmeraldButton onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            Add item
          </EmeraldButton>
        </div>
      </div>
      {uploadNote ? <p className="mb-3 text-[11px] text-slate-600">{uploadNote}</p> : null}

      <Panel
        title={`${heading} register`}
        action={
          <span className="font-mono text-[10px] tabular-nums text-slate-500">
            {unitTotals || "No stock"}
          </span>
        }
      >
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {COLUMNS.map((label) => (
                <TableHead
                  key={label}
                  className="h-9 bg-slate-50 px-3 text-[10px] font-normal text-slate-400"
                >
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={COLUMNS.length}>
                  {base.length === 0 ? (
                    <EmptyState
                      icon={Package}
                      title={`Nothing is filed under ${heading} yet`}
                      description="Add the name, how many, and the unit they are counted in."
                      action={<PillButton onClick={() => setAddOpen(true)}>Add item</PillButton>}
                    />
                  ) : (
                    <p className="px-3 py-8 text-center text-[12px] text-slate-500">
                      No items match these filters.
                    </p>
                  )}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((item) => {
                const counts = countsFor(item, transactions, maintenance)
                const itemStatus = statusFor(counts)
                return (
                  <TableRow key={item.id} className="border-slate-200 hover:bg-slate-50">
                    <TableCell className="px-3 py-2.5">
                      <Link
                        href={`/store/item/${item.id}`}
                        className="block text-[11px] font-normal text-slate-900 hover:text-emerald-700"
                      >
                        {item.name}
                      </Link>
                      <p className="text-[11px] text-slate-500">
                        {item.manufacturer} {item.model}
                      </p>
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-[11px] font-normal text-slate-600">
                      {categoryName(item)}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 font-mono text-[11px] tabular-nums whitespace-nowrap text-slate-900">
                      {counts.total} {item.unit}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-slate-700">{counts.available}</TableCell>
                    <TableCell className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-slate-700">{counts.issued}</TableCell>
                    <TableCell className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-slate-700">{counts.returned}</TableCell>
                    <TableCell className="px-3 py-2.5">
                      {counts.maintenance > 0 ? (
                        <Link
                          href={`/maintenance?store=${slug}&asset=${item.id}`}
                          className="inline-flex h-5 items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 text-[10px] font-normal whitespace-nowrap text-rose-700"
                        >
                          <Wrench className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                          {counts.maintenance} in maintenance
                        </Link>
                      ) : (
                        <span className="text-[11px] font-normal text-slate-400">On the hook</span>
                      )}
                    </TableCell>
                    <TableCell className="px-3 py-2.5"><ConditionBadge condition={item.condition} /></TableCell>
                    <TableCell className="max-w-[160px] px-3 py-2.5 text-[11px] font-normal text-slate-600">
                      <span className="block truncate" title={item.notes || undefined}>{item.notes || "—"}</span>
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          className="rounded-md"
                          onClick={() =>
                            printThermalReceipt(
                              equipmentReceiptHtml({
                                name: item.name,
                                assetTag: item.assetTag,
                                serial: item.serialNumber,
                                store: pageStore?.name ?? heading,
                                unit: item.unit,
                                manufacturer: item.manufacturer,
                                model: item.model,
                                condition: item.condition,
                                state:
                                  itemStatus === "available"
                                    ? "Available"
                                    : itemStatus === "checked_out"
                                      ? "Checked out"
                                      : "In maintenance",
                                acquiredOn: item.acquiredOn,
                                expectedReturn: item.expectedReturn ?? "",
                                total: counts.total,
                                available: counts.available,
                                issued: counts.issued,
                                returned: counts.returned,
                                maintenance: counts.maintenance,
                                notes: item.notes,
                              }),
                            )
                          }
                        >
                          <Printer className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                          Print
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          className="rounded-md"
                          onClick={() => setTagging(item)}
                        >
                          <QrCode className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                          Tag
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          className="rounded-md"
                          onClick={() => setEditing(item)}
                        >
                          Edit
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </Panel>

      <AddEquipmentDialog
        open={addOpen}
        defaultStoreId={pageStore?.id}
        onSaved={() => {
          resetFilters()
          if (searchParams.toString()) router.replace(`/store/${slug}`)
        }}
        onOpenChange={(open) => {
          setAddOpen(open)
          if (!open && searchParams.get("add") === "1") router.replace(`/store/${slug}`)
        }}
      />
      <ArrivalDialog
        open={arrivalOpen}
        defaultStoreId={pageStore?.id}
        onOpenChange={setArrivalOpen}
      />
      <EditEquipmentDialog
        equipment={editing}
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
      />
      <PrintTagDialog
        equipment={tagging}
        open={tagging !== null}
        onOpenChange={(open) => {
          if (!open) setTagging(null)
        }}
      />
    </div>
  )
}
