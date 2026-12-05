"use client"

import * as React from "react"
import { FolderPlus, Plus, Warehouse } from "lucide-react"
import { EmeraldButton, fieldInputClass, FormError, PageIntro, Panel } from "@/components/controls"
import { EmptyState } from "@/components/empty-state"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { sentenceCase } from "@/lib/format"
import { useStore } from "@/lib/store"

const headClass = "h-9 bg-slate-50 px-3 text-[10px] font-normal uppercase tracking-wider text-slate-400"

/**
 * Settings owns the two labels the rest of the app files stock by. A store is a
 * shelf that holds items and gets its own page; a category is an optional label
 * on a single item. Both are added here and appear everywhere on the next
 * snapshot, so the list stays one source of truth instead of a typed store name.
 */
export function SettingsPage() {
  const { stores, categories, equipment, addStore, addCategory } = useStore()

  const [storeName, setStoreName] = React.useState("")
  const [storeCode, setStoreCode] = React.useState("")
  const [categoryName, setCategoryName] = React.useState("")
  const [storeError, setStoreError] = React.useState("")
  const [categoryError, setCategoryError] = React.useState("")
  const [storeNote, setStoreNote] = React.useState("")
  const [categoryNote, setCategoryNote] = React.useState("")
  const [savingStore, setSavingStore] = React.useState(false)
  const [savingCategory, setSavingCategory] = React.useState(false)

  const saveStore = async (event: React.FormEvent) => {
    event.preventDefault()
    setStoreError("")
    setStoreNote("")
    if (!storeName.trim()) {
      setStoreError("Enter the store name.")
      return
    }
    if (!storeCode.trim()) {
      setStoreError("Enter a short code for the store.")
      return
    }
    setSavingStore(true)
    const result = await addStore({ name: storeName, code: storeCode })
    setSavingStore(false)
    if (!result.ok) {
      setStoreError(result.message)
      return
    }
    setStoreNote(`${sentenceCase(storeName)} added. It now has its own store and movement pages.`)
    setStoreName("")
    setStoreCode("")
  }

  const saveCategory = async (event: React.FormEvent) => {
    event.preventDefault()
    setCategoryError("")
    setCategoryNote("")
    if (!categoryName.trim()) {
      setCategoryError("Enter the category name.")
      return
    }
    setSavingCategory(true)
    const result = await addCategory({ name: categoryName })
    setSavingCategory(false)
    if (!result.ok) {
      setCategoryError(result.message)
      return
    }
    setCategoryNote(`${sentenceCase(categoryName)} added. Pick it when adding or editing an item.`)
    setCategoryName("")
  }

  return (
    <div>
      <PageIntro
        title="Settings"
        description="The store locations stock is filed under, and the categories an item can carry."
      />

      <div className="mb-3 grid gap-3 lg:grid-cols-2">
        <Panel title="Add a store location">
          <form className="flex flex-col gap-3 p-3" onSubmit={saveStore}>
            <p className="text-[11px] text-slate-500">
              A store keeps its own items, quantities and movement. Adding one gives it a page in Store
              and Movement straight away.
            </p>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_110px]">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="new-store-name">Store name</Label>
                <Input
                  id="new-store-name"
                  value={storeName}
                  onChange={(event) => setStoreName(sentenceCase(event.target.value))}
                  placeholder="Shoe Store"
                  maxLength={60}
                  className={fieldInputClass}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="new-store-code">Code</Label>
                <Input
                  id="new-store-code"
                  value={storeCode}
                  onChange={(event) => setStoreCode(event.target.value.toUpperCase())}
                  placeholder="SHO"
                  maxLength={12}
                  className={`${fieldInputClass} font-mono uppercase tabular-nums`}
                />
              </div>
            </div>
            <FormError message={storeError} />
            {storeNote ? <p className="text-[11px] text-emerald-700">{storeNote}</p> : null}
            <div>
              <EmeraldButton type="submit" disabled={savingStore}>
                <Warehouse className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                {savingStore ? "Adding…" : "Add store"}
              </EmeraldButton>
            </div>
          </form>
        </Panel>

        <Panel title="Add a category">
          <form className="flex flex-col gap-3 p-3" onSubmit={saveCategory}>
            <p className="text-[11px] text-slate-500">
              Categories group items by what they are, not where they live. Every item may carry one, and
              an item with none is still counted with its store.
            </p>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-category-name">Category name</Label>
              <Input
                id="new-category-name"
                value={categoryName}
                onChange={(event) => setCategoryName(sentenceCase(event.target.value))}
                placeholder="Safety gear"
                maxLength={60}
                className={fieldInputClass}
              />
            </div>
            <FormError message={categoryError} />
            {categoryNote ? <p className="text-[11px] text-emerald-700">{categoryNote}</p> : null}
            <div>
              <EmeraldButton type="submit" disabled={savingCategory}>
                <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                {savingCategory ? "Adding…" : "Add category"}
              </EmeraldButton>
            </div>
          </form>
        </Panel>
      </div>

      <Panel title="Categories" count={categories.length} action={<FolderPlus className="h-3.5 w-3.5 text-slate-400" strokeWidth={1.75} />}>
        {categories.length === 0 ? (
          <div className="p-3">
            <EmptyState
              icon={FolderPlus}
              title="No categories yet"
              description="Add one above, then choose it on an item so the store and reports can group by it."
            />
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 p-3">
            {categories.map((category) => {
              const count = equipment.filter((item) => item.categoryId === category.id).length
              return (
                <span
                  key={category.id}
                  className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700"
                >
                  {category.name}
                  <span className="font-mono text-[10px] tabular-nums text-slate-400">
                    {count} {count === 1 ? "item" : "items"}
                  </span>
                </span>
              )
            })}
          </div>
        )}
      </Panel>

      <div className="mt-3">
        <Panel title="Store locations" count={stores.length}>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {["Code", "Store", "Items"].map((label) => (
                  <TableHead key={label} className={headClass}>{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {stores.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3}>
                    <EmptyState
                      icon={Warehouse}
                      title="No stores yet"
                      description="The seeded stores appear here once the store server has answered."
                    />
                  </TableCell>
                </TableRow>
              ) : stores.map((store) => {
                const count = equipment.filter((item) => item.storeId === store.id).length
                return (
                  <TableRow key={store.id} className="border-slate-200 hover:bg-slate-50">
                    <TableCell className="px-3 py-2.5 font-mono text-[11px] tabular-nums">{store.code}</TableCell>
                    <TableCell className="px-3 py-2.5 text-[12px] font-normal">{store.name}</TableCell>
                    <TableCell className="px-3 py-2.5 font-mono text-[11px] tabular-nums">{count}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Panel>
      </div>
    </div>
  )
}
