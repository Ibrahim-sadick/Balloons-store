"use client"

import * as React from "react"
import Link from "next/link"
import { Download, FileSpreadsheet } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DateField, FilterSelect, PageIntro, SearchField } from "@/components/controls"
import { DeleteSelectedButton, RowCheckbox, useSelection } from "@/components/delete-selection"
import { EmptyState } from "@/components/empty-state"
import { CheckoutBadge, ConditionBadge, MaintenanceBadge, ReturnedBadge } from "@/components/status-badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { downloadXlsx, type ExcelCell, type ExcelSummary } from "@/lib/excel"
import { inRange, isPastDue } from "@/lib/format"
import type { ReportSlug } from "@/lib/reports"
import { countsFor } from "@/lib/stock"
import { useStore } from "@/lib/store"
import { storeToday, type Condition, type Equipment, type Store, type Transaction } from "@/lib/types"

type ReportTab = ReportSlug

// A report is read one store at a time even when no store is picked: the rows
// arrive in store blocks with the store named above them, so a shelf never
// borrows another shelf's quantities.
const AVAILABLE_COLUMNS = ["Tag", "Equipment", "Category", "Unit", "Available", "Out", "Maintenance", "Serial", "Condition"]
const IN_COLUMNS = ["Tag", "Asset", "Unit", "Qty", "Returned by", "Returned", "Condition", "Status"]
const MAINTENANCE_COLUMNS = ["Tag", "Asset", "Unit", "Qty", "Type", "Status", "Opened", "Closed", "Technician"]
const OUT_COLUMNS = ["Tag", "Asset", "Unit", "Qty", "Issued to", "Out", "Due", "Returned", "Condition", "Status"]
// Everything is the one report that names the store per row instead of above a
// block, because its rows are all seven stores mixed together.
const EVERYTHING_COLUMNS = ["Store", "Tag", "Equipment", "Category", "Unit", "Total", "Available", "Out", "Maintenance", "Condition"]

function maintenanceLabel(status: string) {
  return status === "completed" ? "Completed" : status === "in_progress" ? "In progress" : "Scheduled"
}

type OutRecord = {
  id: string
  equipmentId: string
  issuedTo: string
  issuedOn: string
  expectedReturn: string
  conditionOut: Condition
  quantity: number
  returnedQty: number
  returnedOn: string | null
  conditionIn: Condition | null
  open: boolean
}

/**
 * One Out row per check-out for the whole life of that issue: how many units
 * went out, how many came back and the day they came back. The register stops
 * sending the check-out row once it is fully returned, so the returns are folded
 * back in by their `<checkOutId>:<returnId>` prefix — that way checking
 * equipment in never erases its line from the out report.
 */
function outRecords(transactions: Transaction[]): OutRecord[] {
  const groups = new Map<string, Transaction[]>()
  for (const entry of transactions) {
    const key = entry.id.split(":")[0]
    groups.set(key, [...(groups.get(key) ?? []), entry])
  }
  return [...groups.entries()].map(([id, group]) => {
    const returned = group
      .filter((entry) => entry.returnedOn)
      .sort((left, right) => (left.returnedOn ?? "").localeCompare(right.returnedOn ?? ""))
    const lastBack = returned[returned.length - 1]
    return {
      id,
      equipmentId: group[0].equipmentId,
      issuedTo: group[0].issuedTo,
      issuedOn: group[0].issuedOn,
      expectedReturn: group[0].expectedReturn,
      conditionOut: group[0].conditionOut,
      quantity: group.reduce((sum, entry) => sum + entry.quantity, 0),
      returnedQty: returned.reduce((sum, entry) => sum + entry.quantity, 0),
      returnedOn: lastBack?.returnedOn ?? null,
      conditionIn: lastBack?.conditionIn ?? null,
      open: group.some((entry) => !entry.returnedOn),
    }
  })
}

type StoreGroup<T> = {
  id: string
  label: string
  code: string
  count: number
  rows: T[]
}

/** Slices any report into one block per store, named and ordered by store. */
function groupByStore<T>(rows: T[], storeOf: (row: T) => string, stores: Store[]): StoreGroup<T>[] {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const key = storeOf(row)
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  return [...groups.entries()]
    .map(([id, items]) => {
      const store = stores.find((entry) => entry.id === id)
      return {
        id,
        label: store?.name ?? "No store",
        code: store?.code ?? "—",
        count: items.length,
        rows: items,
      }
    })
    .sort((left, right) => left.label.localeCompare(right.label))
}

const headClass = "h-10 bg-slate-50 px-3 text-[10px] font-normal uppercase tracking-wider text-slate-400"
const cellClass = "px-3 py-3 text-[12px] font-normal"
const monoCellClass = "px-3 py-3 font-mono text-[11px] tabular-nums"

/**
 * The heading that opens each store's block: the store is named once and every
 * row under it belongs to that store alone, so the quantities below are never
 * read as a company-wide average.
 */
function StoreHeading({ group, columns }: { group: StoreGroup<unknown>; columns: number }) {
  return (
    <TableRow className="bg-slate-100/80 hover:bg-slate-100/80">
      <TableCell colSpan={columns} className="px-3 py-2">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-[10px] font-normal tracking-wider text-slate-600 uppercase">{group.label}</span>
          <span className="font-mono text-[10px] font-normal tabular-nums text-slate-400">
            {group.code} · {group.count} {group.count === 1 ? "row" : "rows"}
          </span>
        </span>
      </TableCell>
    </TableRow>
  )
}

export function ReportsPage({ tab }: { tab: ReportTab }) {
  const { equipment, transactions, maintenance, stores, categories, deleteRecords, canDelete } = useStore()
  const [from, setFrom] = React.useState("")
  const [to, setTo] = React.useState("")
  // The report itself comes from the route, so the sidebar always names the
  // table being read.
  const [query, setQuery] = React.useState("")
  const [logStatus, setLogStatus] = React.useState("all")
  // A report answers for one store at a time: the tabs are the picker, and the
  // first store stands in until the operator chooses another.
  const [storeFilter, setStoreFilter] = React.useState("")
  const [itemFilter, setItemFilter] = React.useState("all")
  const [categoryFilter, setCategoryFilter] = React.useState("all")
  // Ticked boxes belong to one report at a time: switching reports drops them
  // rather than carrying them into a table where those rows are not even on screen.
  const { selected, toggle, toggleAll, clear } = useSelection()

  const activeStoreId = stores.some((entry) => entry.id === storeFilter) ? storeFilter : (stores[0]?.id ?? "")
  const chosenStore = stores.find((entry) => entry.id === activeStoreId)

  const assetOf = (equipmentId: string) => equipment.find((entry) => entry.id === equipmentId)
  const storeName = (storeId: string) => stores.find((entry) => entry.id === storeId)?.name ?? "—"

  const inScope = (item: Equipment) => item.storeId === activeStoreId
  const inScopeId = (equipmentId: string) => {
    const asset = assetOf(equipmentId)
    return asset ? inScope(asset) : false
  }
  const categoryName = (item: Equipment) =>
    categories.find((category) => category.id === item.categoryId)?.name ?? "—"
  const inCategory = (item: Equipment) =>
    categoryFilter === "all" ||
    (categoryFilter === "uncategorised" ? !item.categoryId : item.categoryId === categoryFilter)

  // The item picker follows the store tab: it offers only the shelves on
  // screen, and a pick left behind by a previous tab falls back to all items.
  const storeItems = equipment.filter(inScope).sort((left, right) => left.name.localeCompare(right.name))
  const itemScopeId = storeItems.some((item) => item.id === itemFilter) ? itemFilter : "all"
  const matchesItem = (equipmentId: string) => itemScopeId === "all" || equipmentId === itemScopeId
  const usedCategories = categories.filter((category) =>
    storeItems.some((item) => item.categoryId === category.id),
  )
  const hasUncategorised = storeItems.some((item) => !item.categoryId)

  // One search box narrows whichever report is open. It is matched against the
  // fields that report shows, so a store, a person or a tag can be typed the
  // same way everywhere.
  const needle = query.trim().toLowerCase()
  const matches = (...fields: (string | number | null | undefined)[]) =>
    needle === "" || fields.some((field) => String(field ?? "").toLowerCase().includes(needle))

  // Every figure on the page is read from the same slice, so the balance, the
  // row counts and the workbook all answer for the same store.
  const scopedEquipment = equipment.filter(inScope)
  const countsById = new Map(scopedEquipment.map((item) => [item.id, countsFor(item, transactions, maintenance)]))

  // Quantities are totalled unit by unit: the register can hold kilos, litres and
  // pieces at once, and those never add up to one honest number.
  const unitLine = (pick: (item: Equipment) => number) => {
    const byUnit = new Map<string, number>()
    for (const item of scopedEquipment) {
      const quantity = pick(item)
      if (quantity <= 0) continue
      const unit = item.unit.trim() || "units"
      byUnit.set(unit, (byUnit.get(unit) ?? 0) + quantity)
    }
    return [...byUnit.entries()]
      .sort((left, right) => left[0].localeCompare(right[0]))
      .map(([unit, quantity]) => `${quantity} ${unit}`)
      .join(" · ")
  }
  const totalLine = unitLine((item) => item.quantity)
  const availableLine = unitLine((item) => countsById.get(item.id)?.available ?? 0)
  const outLine = unitLine((item) => countsById.get(item.id)?.issued ?? 0)
  const returnedLine = unitLine((item) => countsById.get(item.id)?.returned ?? 0)
  const maintenanceLine = unitLine((item) => countsById.get(item.id)?.maintenance ?? 0)

  // Available lists only the assets that still have at least one unit free. The
  // repair logs are passed in, so a job opened a moment ago has already taken
  // its units out of this report rather than after the next reload.
  const available = scopedEquipment
    .filter(
      (item) =>
        countsFor(item, transactions, maintenance).available > 0 &&
        inRange(item.acquiredOn, from, to) &&
        matchesItem(item.id) &&
        inCategory(item) &&
        matches(item.assetTag, item.name, categoryName(item), item.serialNumber, item.condition),
    )
    .sort((left, right) => left.name.localeCompare(right.name))
  const out = outRecords(transactions)
    .filter(
      (item) =>
        inScopeId(item.equipmentId) &&
        inRange(item.issuedOn, from, to) &&
        matchesItem(item.equipmentId) &&
        matches(assetOf(item.equipmentId)?.assetTag, assetOf(item.equipmentId)?.name, item.issuedTo),
    )
    .sort((left, right) => right.issuedOn.localeCompare(left.issuedOn))
  const back = transactions.filter(
    (item) =>
      inScopeId(item.equipmentId) &&
      item.returnedOn &&
      inRange(item.returnedOn, from, to) &&
      matchesItem(item.equipmentId) &&
      matches(assetOf(item.equipmentId)?.assetTag, assetOf(item.equipmentId)?.name, item.returnedBy || item.issuedTo),
  )
  const logs = maintenance.filter(
    (item) =>
      inScopeId(item.equipmentId) &&
      inRange(item.openedOn, from, to) &&
      (logStatus === "all" || item.status === logStatus) &&
      matchesItem(item.equipmentId) &&
      matches(assetOf(item.equipmentId)?.assetTag, assetOf(item.equipmentId)?.name, item.type, item.technician),
  )

  // The quick report: one row per item of the chosen store, every counter on the
  // same line. It is a stock snapshot, so the date range does not narrow it.
  const everything = scopedEquipment
    .filter(
      (item) =>
        matchesItem(item.id) &&
        inCategory(item) &&
        matches(item.assetTag, item.name, storeName(item.storeId), categoryName(item), item.serialNumber, item.condition),
    )
    .sort(
      (left, right) =>
        storeName(left.storeId).localeCompare(storeName(right.storeId)) || left.name.localeCompare(right.name),
    )

  // One block per store in every report, in the same order, so a reader moving
  // from Available to Check out keeps their place on the shelf.
  const availableGroups = groupByStore(available, (item) => item.storeId, stores)
  const outGroups = groupByStore(out, (item) => assetOf(item.equipmentId)?.storeId ?? "", stores)
  const backGroups = groupByStore(back, (item) => assetOf(item.equipmentId)?.storeId ?? "", stores)
  const maintenanceGroups = groupByStore(logs, (item) => assetOf(item.equipmentId)?.storeId ?? "", stores)

  // Every report names the asset by its tag as well as its name, so a row can be
  // matched to the physical item without reading an internal transaction id.
  const assetTag = (equipmentId: string) => equipment.find((entry) => entry.id === equipmentId)?.assetTag ?? "—"
  const assetName = (equipmentId: string) => equipment.find((entry) => entry.id === equipmentId)?.name ?? ""
  const assetUnit = (equipmentId: string) => equipment.find((entry) => entry.id === equipmentId)?.unit ?? ""

  // Available and Everything list the assets themselves; the other reports list
  // records, so the ticked keys point at different tables.
  const listed: Equipment[] | null = tab === "available" ? available : tab === "everything" ? everything : null
  const rows: { id: string }[] = listed ?? (tab === "in" ? back : tab === "maintenance" ? logs : out)
  const picked = selected.filter((id) => rows.some((row) => row.id === id))

  const describe = (id: string) => {
    if (listed) {
      const row = listed.find((item) => item.id === id)
      return row ? `${row.assetTag} ${row.name}` : id
    }
    if (tab === "maintenance") {
      const row = logs.find((item) => item.id === id)
      return row ? `${assetTag(row.equipmentId)} ${assetName(row.equipmentId)} · ${row.type}` : id
    }
    if (tab === "out") {
      const row = out.find((item) => item.id === id)
      return row ? `Check out · ${assetTag(row.equipmentId)} ${assetName(row.equipmentId)} · ${row.quantity} · ${row.issuedTo}` : id
    }
    const row = transactions.find((item) => item.id === id)
    if (!row) return id
    const who = row.returnedBy || row.issuedTo
    return `Check in · ${assetTag(row.equipmentId)} ${assetName(row.equipmentId)} · ${who}`
  }

  // The tick column only exists for the account allowed to delete, so the other
  // sign-ins read the report without an empty gutter at its left edge.
  const cols = (count: number) => count + (canDelete ? 1 : 0)

  // Each report removes a different kind of record: available lists the assets
  // themselves, in lists check-ins, out lists whole check-outs (their returns go
  // with them), maintenance lists repair logs.
  const removePicked = () =>
    deleteRecords(
      tab === "available" || tab === "everything"
        ? "equipment"
        : tab === "maintenance"
          ? "maintenance"
          : "movement",
      picked,
    )

  const warning =
    tab === "available" || tab === "everything"
      ? "This cannot be undone. Deleting an asset also removes every check-out, check-in and repair log recorded against it."
      : tab === "maintenance"
        ? "This cannot be undone. Deleting a repair that is still in progress puts its units back as available straight away."
        : tab === "out"
          ? "This cannot be undone. Deleting a check-out removes its whole record, including every check-in made against it."
          : "This cannot be undone. Deleting a check-in sends those units back out straight away."

  // The workbook closes with the balance of the slice it reports on, never the
  // whole company, and each line is given unit by unit rather than added up.
  const scopeLabel = chosenStore?.name ?? ""
  const balance: ExcelSummary[] = [
    { label: `Total balance of all assets${scopeLabel ? ` · ${scopeLabel}` : ""}` },
    { label: "Total on the register", value: totalLine || "0" },
    { label: "Available", value: availableLine || "0" },
    { label: "Still out", value: outLine || "0" },
    { label: "Back in", value: returnedLine || "0" },
    { label: "In maintenance", value: maintenanceLine || "0" },
  ]

  const exportSection = (title: string, section: string, headers: string[], exportRows: ExcelCell[][]) => {
    const range = from || to ? `-${from || "start"}-${to || "today"}` : ""
    const fileScope = chosenStore?.code ? `-${chosenStore.code.toLowerCase()}` : ""
    downloadXlsx(`ballons-${section}${fileScope}-${storeToday()}${range}.xlsx`, `${title}${scopeLabel ? ` · ${scopeLabel}` : ""}`, headers, exportRows, {
      title: `${title}${scopeLabel ? ` · ${scopeLabel}` : ""}`,
      summary: balance,
    })
  }

  const exportAvailable = () =>
    exportSection(
      "Report of Available",
      "available",
      ["Store", "Tag", "Equipment", "Category", "Unit", "Available", "Out", "Maintenance", "Serial", "Condition"],
      available.map((item) => {
        const counts = countsFor(item, transactions, maintenance)
        return [
          storeName(item.storeId),
          item.assetTag,
          item.name,
          categoryName(item),
          item.unit,
          counts.available,
          counts.issued,
          counts.maintenance,
          item.serialNumber,
          item.condition,
        ]
      }),
    )

  // The quick report either mirrors the page's search and store filters or it
  // is not quick any more, so it is built from the same `everything` slice.
  const exportEverything = () =>
    exportSection(
      "Report of Everything",
      "everything",
      ["Store", "Tag", "Equipment", "Category", "Unit", "Total", "Available", "Out", "Maintenance", "Condition"],
      everything.map((item) => {
        const counts = countsFor(item, transactions, maintenance)
        return [
          storeName(item.storeId),
          item.assetTag,
          item.name,
          categoryName(item),
          item.unit,
          counts.total,
          counts.available,
          counts.issued,
          counts.maintenance,
          item.condition,
        ]
      }),
    )

  const exportOut = () =>
    exportSection(
      "Report of Check Out",
      "out",
      ["Store", "Tag", "Asset", "Unit", "Qty", "Issued to", "Out", "Due", "Returned", "Condition out", "Condition in", "Status"],
      out.map((item) => [
        storeName(assetOf(item.equipmentId)?.storeId ?? ""),
        assetTag(item.equipmentId),
        assetName(item.equipmentId),
        assetUnit(item.equipmentId),
        item.quantity,
        item.issuedTo,
        item.issuedOn,
        item.expectedReturn,
        item.returnedOn ?? "",
        item.conditionOut,
        item.conditionIn ?? "Pending",
        item.open ? (isPastDue(item.expectedReturn, storeToday()) ? "Overdue" : "Open") : "Returned",
      ]),
    )

  const exportIn = () =>
    exportSection(
      "Report of Check In",
      "in",
      ["Store", "Tag", "Asset", "Unit", "Qty", "Returned by", "Returned", "Condition", "Status"],
      back.map((item) => [
        storeName(assetOf(item.equipmentId)?.storeId ?? ""),
        assetTag(item.equipmentId),
        assetName(item.equipmentId),
        assetUnit(item.equipmentId),
        item.quantity,
        item.returnedBy || item.issuedTo,
        item.returnedOn ?? "",
        item.conditionIn ?? "Pending",
        "Returned",
      ]),
    )

  const exportMaintenance = () =>
    exportSection(
      "Report of Maintenance",
      "maintenance",
      ["Store", "Tag", "Asset", "Unit", "Qty", "Type", "Status", "Opened", "Closed", "Technician"],
      logs.map((item) => [
        storeName(assetOf(item.equipmentId)?.storeId ?? ""),
        assetTag(item.equipmentId),
        assetName(item.equipmentId),
        assetUnit(item.equipmentId),
        item.quantity,
        item.type,
        maintenanceLabel(item.status),
        item.openedOn,
        item.completedOn ?? "",
        item.technician,
      ]),
    )

  // One report owns one table, so the Excel button and the row count always
  // follow whatever the picker is showing.
  const report = {
    available: { label: "Available", count: available.length, exportRows: exportAvailable },
    in: { label: "Check in", count: back.length, exportRows: exportIn },
    maintenance: { label: "Maintenance", count: logs.length, exportRows: exportMaintenance },
    out: { label: "Check out", count: out.length, exportRows: exportOut },
    everything: { label: "Everything", count: everything.length, exportRows: exportEverything },
  } satisfies Record<ReportTab, { label: string; count: number; exportRows: () => void }>

  const active = report[tab]
  const reportHref = chosenStore ? `/store/${chosenStore.slug}` : "/store/balloon"
  const movementHref = `/transactions/${chosenStore?.slug ?? "balloon"}`
  const maintenanceHref = `/maintenance?store=${chosenStore?.slug ?? "balloon"}`

  return (
    <div>
      <PageIntro
        title="Reports"
        description={`${scopedEquipment.length} item${scopedEquipment.length === 1 ? "" : "s"} · ${availableLine || "0"} available`}
      />

      {/* The seven stores as tabs: a report answers for one store at a time, so
          no figure on the page is a mix of several shelves. */}
      <div
        role="tablist"
        aria-label="Report by store"
        className="mb-3 flex flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-white p-1"
      >
        {stores.map((store) => {
          const isActive = store.id === activeStoreId
          return (
            <button
              key={store.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                if (isActive) return
                setStoreFilter(store.id)
                setItemFilter("all")
                setCategoryFilter("all")
                clear()
              }}
              className={
                isActive
                  ? "inline-flex h-6 items-center rounded-sm bg-slate-900 px-2.5 text-[10px] font-normal whitespace-nowrap text-white"
                  : "inline-flex h-6 items-center rounded-sm px-2.5 text-[10px] font-normal whitespace-nowrap text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              }
            >
              {store.name}
            </button>
          )
        })}
      </div>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {tab === "maintenance" ? (
            <FilterSelect
              value={logStatus}
              onChange={(value) => {
                setLogStatus(value)
                clear()
              }}
              options={[
                { value: "all", label: "All statuses" },
                { value: "scheduled", label: "Scheduled" },
                { value: "in_progress", label: "In progress" },
                { value: "completed", label: "Completed" },
              ]}
            />
          ) : null}
          <span className="text-[10px] text-slate-400">
            {active.label} · {active.count} {active.count === 1 ? "row" : "rows"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <DeleteSelectedButton
            count={picked.length}
            labels={picked.map(describe)}
            title="Delete"
            warning={warning}
            onConfirm={removePicked}
            onClear={clear}
          />
          <ExportButton onClick={active.exportRows} />
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchField value={query} onChange={setQuery} placeholder="Search this report" />
        <FilterSelect
          value={itemScopeId}
          onChange={(value) => {
            setItemFilter(value)
            clear()
          }}
          options={[
            { value: "all", label: "All items" },
            ...storeItems.map((item) => ({ value: item.id, label: item.name })),
          ]}
        />
        {tab === "available" || tab === "everything" ? (
          <FilterSelect
            value={categoryFilter}
            onChange={(value) => {
              setCategoryFilter(value)
              clear()
            }}
            options={[
              { value: "all", label: "All categories" },
              ...usedCategories.map((category) => ({ value: category.id, label: category.name })),
              ...(hasUncategorised ? [{ value: "uncategorised", label: "Uncategorised" }] : []),
            ]}
          />
        ) : null}
        {/* Everything is a stock snapshot, so a date range would only pretend
            to narrow it. */}
        {tab === "everything" ? null : (
          <>
            <DateField
              value={from}
              onChange={setFrom}
              icon={<span className="text-[10px] text-slate-400">From</span>}
            />
            <DateField
              value={to}
              onChange={setTo}
              icon={<span className="text-[10px] text-slate-400">To</span>}
            />
          </>
        )}
      </div>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {/* Only the report the picker names is mounted, so the four tables never
            stack on top of each other. */}
        {tab === "available" ? (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {canDelete ? (
                  <TableHead className={`${headClass} w-8 pr-0`}>
                    <RowCheckbox
                      checked={rows.length > 0 && picked.length === rows.length}
                      onChange={() => toggleAll(rows.map((item) => item.id))}
                      label="Select every asset in this report"
                      disabled={rows.length === 0}
                    />
                  </TableHead>
                ) : null}
                {AVAILABLE_COLUMNS.map((label) => (
                  <TableHead key={label} className={headClass}>{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {available.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={cols(AVAILABLE_COLUMNS.length)}>
                    <EmptyState
                      icon={FileSpreadsheet}
                      title="Nothing is available"
                      description={
                        scopedEquipment.length === 0
                          ? "No items are filed under this store."
                          : "No available assets fall in this date range."
                      }
                      action={scopedEquipment.length === 0 ? <ReportAction href={reportHref} label="Add an item" /> : undefined}
                    />
                  </TableCell>
                </TableRow>
              ) : availableGroups.map((group) => (
                <React.Fragment key={group.id}>
                  <StoreHeading group={group} columns={cols(AVAILABLE_COLUMNS.length)} />
                  {group.rows.map((item) => {
                    // One read of the ledger per row feeds all four counters, so
                    // available + out + maintenance always add up to the total.
                    const counts = countsFor(item, transactions, maintenance)
                    return (
                      <TableRow key={item.id} className="border-slate-200 hover:bg-slate-50">
                        {canDelete ? (
                          <TableCell className="w-8 px-3 py-3">
                            <RowCheckbox
                              checked={selected.includes(item.id)}
                              onChange={() => toggle(item.id)}
                              label={`Select ${item.assetTag} ${item.name}`}
                            />
                          </TableCell>
                        ) : null}
                        <TableCell className={monoCellClass}>{item.assetTag}</TableCell>
                        <TableCell className={cellClass}>{item.name}</TableCell>
                        <TableCell className={cellClass}>{categoryName(item)}</TableCell>
                        <TableCell className={cellClass}>{item.unit}</TableCell>
                        <TableCell className={monoCellClass}>{counts.available}</TableCell>
                        <TableCell className={monoCellClass}>{counts.issued}</TableCell>
                        <TableCell className={monoCellClass}>{counts.maintenance}</TableCell>
                        <TableCell className={monoCellClass}>{item.serialNumber}</TableCell>
                        <TableCell className="px-3 py-3"><ConditionBadge condition={item.condition} /></TableCell>
                      </TableRow>
                    )
                  })}
                </React.Fragment>
              ))}
            </TableBody>
          </Table>
        ) : null}

        {tab === "everything" ? (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {canDelete ? (
                  <TableHead className={`${headClass} w-8 pr-0`}>
                    <RowCheckbox
                      checked={rows.length > 0 && picked.length === rows.length}
                      onChange={() => toggleAll(rows.map((item) => item.id))}
                      label="Select every item in this report"
                      disabled={rows.length === 0}
                    />
                  </TableHead>
                ) : null}
                {EVERYTHING_COLUMNS.map((label) => (
                  <TableHead key={label} className={headClass}>{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {everything.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={cols(EVERYTHING_COLUMNS.length)}>
                    <EmptyState
                      icon={FileSpreadsheet}
                      title="Nothing to report"
                      description={
                        scopedEquipment.length === 0
                          ? "No items are filed under this store."
                          : "No item matches this search."
                      }
                      action={scopedEquipment.length === 0 ? <ReportAction href={reportHref} label="Add an item" /> : undefined}
                    />
                  </TableCell>
                </TableRow>
              ) : everything.map((item) => {
                // The same four counters as Available, read once per row, so
                // total = available + out + maintenance on every line.
                const counts = countsFor(item, transactions, maintenance)
                return (
                  <TableRow key={item.id} className="border-slate-200 hover:bg-slate-50">
                    {canDelete ? (
                      <TableCell className="w-8 px-3 py-3">
                        <RowCheckbox
                          checked={selected.includes(item.id)}
                          onChange={() => toggle(item.id)}
                          label={`Select ${item.assetTag} ${item.name}`}
                        />
                      </TableCell>
                    ) : null}
                    <TableCell className={cellClass}>{storeName(item.storeId)}</TableCell>
                    <TableCell className={monoCellClass}>{item.assetTag}</TableCell>
                    <TableCell className={cellClass}>{item.name}</TableCell>
                    <TableCell className={cellClass}>{categoryName(item)}</TableCell>
                    <TableCell className={cellClass}>{item.unit}</TableCell>
                    <TableCell className={monoCellClass}>{counts.total}</TableCell>
                    <TableCell className={monoCellClass}>{counts.available}</TableCell>
                    <TableCell className={monoCellClass}>{counts.issued}</TableCell>
                    <TableCell className={monoCellClass}>{counts.maintenance}</TableCell>
                    <TableCell className="px-3 py-3"><ConditionBadge condition={item.condition} /></TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        ) : null}

        {tab === "in" ? (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {canDelete ? (
                  <TableHead className={`${headClass} w-8 pr-0`}>
                    <RowCheckbox
                      checked={rows.length > 0 && picked.length === rows.length}
                      onChange={() => toggleAll(rows.map((item) => item.id))}
                      label="Select every check-in in this report"
                      disabled={rows.length === 0}
                    />
                  </TableHead>
                ) : null}
                {IN_COLUMNS.map((label) => (
                  <TableHead key={label} className={headClass}>{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {back.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={cols(IN_COLUMNS.length)}>
                    <EmptyState
                      icon={FileSpreadsheet}
                      title="Nothing has come back"
                      description="Returned assets show here in any condition, grouped by store."
                    />
                  </TableCell>
                </TableRow>
              ) : backGroups.map((group) => (
                <React.Fragment key={group.id}>
                  <StoreHeading group={group} columns={cols(IN_COLUMNS.length)} />
                  {group.rows.map((item) => (
                    <TableRow key={item.id} className="border-slate-200 hover:bg-slate-50">
                      {canDelete ? (
                        <TableCell className="w-8 px-3 py-3">
                          <RowCheckbox
                            checked={selected.includes(item.id)}
                            onChange={() => toggle(item.id)}
                            label={`Select the check in of ${item.quantity} ${assetName(item.equipmentId)} on ${item.returnedOn}`}
                          />
                        </TableCell>
                      ) : null}
                      <TableCell className={monoCellClass}>{assetTag(item.equipmentId)}</TableCell>
                      <TableCell className={cellClass}>{assetName(item.equipmentId)}</TableCell>
                      <TableCell className={cellClass}>{assetUnit(item.equipmentId)}</TableCell>
                      <TableCell className={monoCellClass}>{item.quantity}</TableCell>
                      <TableCell className={cellClass}>{item.returnedBy || item.issuedTo}</TableCell>
                      <TableCell className={monoCellClass}>{item.returnedOn}</TableCell>
                      <TableCell className="px-3 py-3">
                        {item.conditionIn ? <ConditionBadge condition={item.conditionIn} /> : <span className="text-[10px] text-slate-400">Pending</span>}
                      </TableCell>
                      <TableCell className="px-3 py-3"><ReturnedBadge /></TableCell>
                    </TableRow>
                  ))}
                </React.Fragment>
              ))}
            </TableBody>
          </Table>
        ) : null}

        {tab === "maintenance" ? (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {canDelete ? (
                  <TableHead className={`${headClass} w-8 pr-0`}>
                    <RowCheckbox
                      checked={rows.length > 0 && picked.length === rows.length}
                      onChange={() => toggleAll(rows.map((item) => item.id))}
                      label="Select every maintenance log in this report"
                      disabled={rows.length === 0}
                    />
                  </TableHead>
                ) : null}
                {MAINTENANCE_COLUMNS.map((label) => (
                  <TableHead key={label} className={headClass}>{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={cols(MAINTENANCE_COLUMNS.length)}>
                    <EmptyState
                      icon={FileSpreadsheet}
                      title="No maintenance rows"
                      description={
                        maintenance.length === 0
                          ? "No repair or calibration has been logged."
                          : "No logs for this store were opened in this date range."
                      }
                      action={maintenance.length === 0 ? <ReportAction href={maintenanceHref} label="Log maintenance" /> : undefined}
                    />
                  </TableCell>
                </TableRow>
              ) : maintenanceGroups.map((group) => (
                <React.Fragment key={group.id}>
                  <StoreHeading group={group} columns={cols(MAINTENANCE_COLUMNS.length)} />
                  {group.rows.map((item) => (
                    <TableRow key={item.id} className="border-slate-200 hover:bg-slate-50">
                      {canDelete ? (
                        <TableCell className="w-8 px-3 py-3">
                          <RowCheckbox
                            checked={selected.includes(item.id)}
                            onChange={() => toggle(item.id)}
                            label={`Select the ${item.type} log for ${assetTag(item.equipmentId)} on ${item.openedOn}`}
                          />
                        </TableCell>
                      ) : null}
                      <TableCell className={monoCellClass}>{assetTag(item.equipmentId)}</TableCell>
                      <TableCell className={cellClass}>{assetName(item.equipmentId)}</TableCell>
                      <TableCell className={cellClass}>{assetUnit(item.equipmentId)}</TableCell>
                      <TableCell className={monoCellClass}>{item.quantity}</TableCell>
                      <TableCell className={cellClass}>{item.type}</TableCell>
                      <TableCell className="px-3 py-3"><MaintenanceBadge status={item.status} /></TableCell>
                      <TableCell className={monoCellClass}>{item.openedOn}</TableCell>
                      <TableCell className={monoCellClass}>{item.completedOn ?? "—"}</TableCell>
                      <TableCell className={cellClass}>{item.technician}</TableCell>
                    </TableRow>
                  ))}
                </React.Fragment>
              ))}
            </TableBody>
          </Table>
        ) : null}

        {tab === "out" ? (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {canDelete ? (
                  <TableHead className={`${headClass} w-8 pr-0`}>
                    <RowCheckbox
                      checked={rows.length > 0 && picked.length === rows.length}
                      onChange={() => toggleAll(rows.map((item) => item.id))}
                      label="Select every check-out in this report"
                      disabled={rows.length === 0}
                    />
                  </TableHead>
                ) : null}
                {OUT_COLUMNS.map((label) => (
                  <TableHead key={label} className={headClass}>{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {out.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={cols(OUT_COLUMNS.length)}>
                    <EmptyState
                      icon={FileSpreadsheet}
                      title="No check-outs recorded"
                      description={
                        transactions.length === 0
                          ? "No equipment has been issued yet."
                          : "No check-out was issued for this store in this date range."
                      }
                      action={transactions.length === 0 ? <ReportAction href={movementHref} label="Check out" /> : undefined}
                    />
                  </TableCell>
                </TableRow>
              ) : outGroups.map((group) => (
                <React.Fragment key={group.id}>
                  <StoreHeading group={group} columns={cols(OUT_COLUMNS.length)} />
                  {group.rows.map((item) => (
                    <TableRow key={item.id} className="border-slate-200 hover:bg-slate-50">
                      {canDelete ? (
                        <TableCell className="w-8 px-3 py-3">
                          <RowCheckbox
                            checked={selected.includes(item.id)}
                            onChange={() => toggle(item.id)}
                            label={`Select the check out of ${item.quantity} ${assetName(item.equipmentId)} to ${item.issuedTo}`}
                          />
                        </TableCell>
                      ) : null}
                      <TableCell className={monoCellClass}>{assetTag(item.equipmentId)}</TableCell>
                      <TableCell className={cellClass}>{assetName(item.equipmentId)}</TableCell>
                      <TableCell className={cellClass}>{assetUnit(item.equipmentId)}</TableCell>
                      <TableCell className={monoCellClass}>{item.quantity}</TableCell>
                      <TableCell className={cellClass}>{item.issuedTo}</TableCell>
                      <TableCell className={monoCellClass}>{item.issuedOn}</TableCell>
                      <TableCell className={monoCellClass}>{item.expectedReturn}</TableCell>
                      <TableCell className={monoCellClass}>{item.returnedOn ?? "—"}</TableCell>
                      <TableCell className="px-3 py-3">
                        <span className="inline-flex flex-wrap items-center gap-1">
                          <ConditionBadge condition={item.conditionOut} />
                          <span className="text-slate-400">→</span>
                          {item.conditionIn ? <ConditionBadge condition={item.conditionIn} /> : <span className="text-[10px] font-normal text-slate-400">Pending</span>}
                        </span>
                      </TableCell>
                      <TableCell className="px-3 py-3">
                        {item.open ? <CheckoutBadge overdue={isPastDue(item.expectedReturn, storeToday())} /> : <ReturnedBadge />}
                      </TableCell>
                    </TableRow>
                  ))}
                </React.Fragment>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </section>
    </div>
  )
}

function ExportButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      className="h-8 gap-1.5 rounded-md bg-emerald-600 px-3 text-[11px] leading-none font-normal whitespace-nowrap text-white shadow-2xs hover:bg-emerald-700 focus-visible:border-emerald-700 focus-visible:ring-emerald-600/30"
      onClick={onClick}
    >
      <Download className="size-3.5 shrink-0" strokeWidth={1.75} />
      Export Excel
    </Button>
  )
}

function ReportAction({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex h-7 items-center rounded-full bg-emerald-600 px-3.5 text-[10px] leading-none font-normal whitespace-nowrap text-white hover:bg-emerald-700"
    >
      {label}
    </Link>
  )
}
