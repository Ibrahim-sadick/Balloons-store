"use client"

import * as React from "react"
import { PackageCheck } from "lucide-react"
import {
  EmeraldButton,
  fieldInputClass,
  FilterSelect,
  FormError,
} from "@/components/controls"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ConditionBadge } from "@/components/status-badge"
import { storeToday, type Condition, type Transaction } from "@/lib/types"
import { cancelNavProgress, runLoadingLine } from "@/lib/nav-progress"
import { useStore } from "@/lib/store"
import { useResetWhen } from "@/hooks/use-reset-when"

const conditionsIn: Condition[] = ["New", "Good", "Fair", "Damaged"]

export function ReturnItemDialog({
  transaction,
  defaultStoreId,
  open,
  onOpenChange,
  onReturned,
}: {
  transaction: Transaction | null
  defaultStoreId?: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onReturned?: () => void
}) {
  const { equipment, stores, transactions, returnEquipment } = useStore()
  const openCheckouts = transactions.filter((item) => !item.returnedOn)
  const [storeId, setStoreId] = React.useState("")
  const [selectedId, setSelectedId] = React.useState("")
  const [returnedOn, setReturnedOn] = React.useState(storeToday())
  const [returnedBy, setReturnedBy] = React.useState("")
  const [condition, setCondition] = React.useState<Condition>("Good")
  const [notes, setNotes] = React.useState("")
  const [returnQty, setReturnQty] = React.useState("1")
  const [error, setError] = React.useState("")
  const [saving, setSaving] = React.useState(false)

  // An item comes back to the store it left, so the store is picked first and
  // then only that store's open check-outs are offered.
  const storeOf = (equipmentId: string) => equipment.find((item) => item.id === equipmentId)?.storeId ?? ""
  const firstCheckoutInStore = (id: string) =>
    openCheckouts.find((item) => storeOf(item.equipmentId) === id)?.id ?? ""

  useResetWhen(`${open}:${transaction?.id ?? ""}:${defaultStoreId ?? ""}`, () => {
    // A return opens on the store the page is showing; a row's own check-in
    // still opens on the store that equipment belongs to.
    const fromRow = transaction && !transaction.returnedOn ? transaction : null
    const startStore = fromRow
      ? storeOf(fromRow.equipmentId)
      : defaultStoreId && stores.some((entry) => entry.id === defaultStoreId)
        ? defaultStoreId
        : openCheckouts[0]
          ? storeOf(openCheckouts[0].equipmentId)
          : ""
    const initial = fromRow ?? openCheckouts.find((item) => storeOf(item.equipmentId) === startStore)
    setStoreId(startStore)
    setSelectedId(initial?.id ?? "")
    setReturnedOn(storeToday())
    setReturnedBy(initial?.issuedTo ?? "")
    setReturnQty(String(initial?.quantity ?? 1))
    setCondition("Good")
    setNotes("")
    setError(!initial && openCheckouts.length === 0 ? "Nothing is currently outside." : "")
    setSaving(false)
  })

  const storeCheckouts = openCheckouts.filter((item) => storeOf(item.equipmentId) === storeId)
  const chosenStore = stores.find((item) => item.id === storeId)
  const selected = storeCheckouts.find((item) => item.id === selectedId) ?? null
  const asset = equipment.find((item) => item.id === selected?.equipmentId)
  const unit = asset?.unit ?? ""
  const comingBack = Number(returnQty)
  const stayingOut = selected && Number.isInteger(comingBack) ? Math.max(0, selected.quantity - comingBack) : selected?.quantity ?? 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (event) => {
            event.preventDefault()
            if (!selected || saving) return
            // Equipment comes back on or before today; a later day would put a
            // return on the books before it happened.
            if (returnedOn > storeToday()) {
              setError("The return date cannot be later than today.")
              return
            }
            setSaving(true)
            // The top line is this save's own progress: it runs while the ledger
            // is written and only lets the dialog go once the bar is empty again.
            const line = runLoadingLine()
            try {
              const result = await returnEquipment({
                transactionId: selected.id,
                conditionIn: condition,
                notes,
                returnedOn,
                returnedBy,
                quantity: comingBack,
              })
              if (!result.ok) {
                // A refusal is not a receipt: drop the line and say why instead.
                cancelNavProgress()
                setError(result.message)
                return
              }
              await line
              onReturned?.()
              onOpenChange(false)
            } finally {
              setSaving(false)
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Return equipment (IN)</DialogTitle>
            <DialogDescription>
              Check the item back in. A damaged return goes to maintenance.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label>Store</Label>
              <FilterSelect
                value={storeId}
                onChange={(value) => {
                  const nextId = firstCheckoutInStore(value)
                  const next = openCheckouts.find((item) => item.id === nextId)
                  setStoreId(value)
                  setSelectedId(nextId)
                  setReturnedBy(next?.issuedTo ?? "")
                  setReturnQty(String(next?.quantity ?? 1))
                }}
                options={stores.map((item) => ({ value: item.id, label: item.name }))}
                className="w-full"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Item outside in {chosenStore?.name ?? "this store"}</Label>
              {storeCheckouts.length ? (
                <FilterSelect
                  value={selectedId}
                  onChange={(value) => {
                    setSelectedId(value)
                    const next = storeCheckouts.find((item) => item.id === value)
                    setReturnedBy(next?.issuedTo ?? "")
                    setReturnQty(String(next?.quantity ?? 1))
                  }}
                  options={storeCheckouts.map((item) => {
                    const piece = equipment.find((entry) => entry.id === item.equipmentId)
                    return {
                      value: item.id,
                      label: `${piece?.assetTag ?? item.id} · ${piece?.name ?? "Item"} · ${item.quantity} ${piece?.unit ?? ""} out · ${item.issuedTo}`,
                    }
                  })}
                  className="w-full"
                />
              ) : (
                <p className="flex h-8 items-center text-[11px] text-slate-500">
                  Nothing from this store is outside.
                </p>
              )}
            </div>
          </div>
          {selected ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="return-qty">Number coming back{unit ? ` (${unit})` : ""}</Label>
              <Input
                id="return-qty"
                type="number"
                min={1}
                max={selected.quantity}
                step={1}
                value={returnQty}
                onChange={(event) => setReturnQty(event.target.value)}
                className={`${fieldInputClass} font-mono tabular-nums`}
              />
              <p className="text-[10px] font-normal text-slate-500">
                {selected.quantity} {unit} are out. {stayingOut} {unit} stay out.
              </p>
            </div>
          ) : null}
          {selected ? (
            <div className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2">
              <span className="text-[11px] font-normal text-slate-500">Condition out</span>
              <ConditionBadge condition={selected.conditionOut} />
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="return-date">Return date</Label>
              <Input
                id="return-date"
                type="date"
                max={storeToday()}
                value={returnedOn}
                onChange={(event) => setReturnedOn(event.target.value)}
                className={`${fieldInputClass} font-mono tabular-nums`}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="return-by">Returned by</Label>
              <Input
                id="return-by"
                value={returnedBy}
                onChange={(event) => setReturnedBy(event.target.value)}
                className={fieldInputClass}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Condition upon return</Label>
            <FilterSelect
              value={condition}
              onChange={(value) => setCondition(value as Condition)}
              options={conditionsIn.map((entry) => ({ value: entry, label: entry }))}
              className="w-full"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="return-notes">Return notes</Label>
            <Textarea
              id="return-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Inspection remarks"
              className="min-h-16 rounded-md border-slate-200 text-[12px] shadow-2xs"
            />
          </div>
          <p className="text-[11px] text-slate-500">
            {asset ? `${asset.assetTag} comes back as ${condition === "Damaged" ? "maintenance" : "available"} in ${chosenStore?.name ?? "the store"}.` : `Choose an item still outside in ${chosenStore?.name ?? "this store"}.`}
          </p>
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" className="rounded-md" disabled={saving} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <EmeraldButton type="submit" disabled={!selected || saving} aria-busy={saving}>
              <PackageCheck className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              {saving ? "Returning..." : "Return equipment"}
            </EmeraldButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
