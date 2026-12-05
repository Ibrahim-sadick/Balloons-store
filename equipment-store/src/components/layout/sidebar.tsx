"use client"

import * as React from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Headset,
  LayoutDashboard,
  LayoutList,
  Menu,
  MessageCircle,
  Minus,
  Package,
  PackageCheck,
  Phone,
  Plane,
  Plus,
  ScrollText,
  Settings,
  Shirt,
  Truck,
  Users,
  UtensilsCrossed,
  Wrench,
} from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import logo from "@/shine baloons.png"
import { orderedStores, type StoreLink } from "@/lib/stores"
import { REPORT_SECTIONS } from "@/lib/reports"
import { useStore } from "@/lib/store"
import { cn } from "@/lib/utils"

export type NavChild = { href: string; label: string; icon: typeof Package }

export type NavItem = {
  href: string
  label: string
  icon: typeof Package
  children?: NavChild[]
}

// Each store keeps the same mark wherever it is named, so the sub-menu under
// Store and the one under Movement read alike.
const STORE_ICONS: Record<string, typeof Package> = {
  balloon: Package,
  mechanics: Wrench,
  pilot: Plane,
  staff: Users,
  laundry: Shirt,
  foods: UtensilsCrossed,
  "mobile-camps": Truck,
}

const REPORT_ICONS: Record<string, typeof Package> = {
  available: PackageCheck,
  in: ArrowDownToLine,
  out: ArrowUpFromLine,
  maintenance: Wrench,
  everything: LayoutList,
}

export const navSections = (storeLinks: StoreLink[]): { label: string; items: NavItem[] }[] => [
  {
    label: "Menu",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      {
        // Store has no page of its own: the row opens the sections instead, and
        // each one is a single place stock is kept.
        href: "/store",
        label: "Store",
        icon: Package,
        children: storeLinks.map((store) => ({
          href: `/store/${store.slug}`,
          label: store.label,
          icon: STORE_ICONS[store.slug] ?? Package,
        })),
      },
      {
        // Movement has no page of its own either: the row opens the stores, and
        // each one is its own register of what left and came back.
        href: "/transactions",
        label: "Movement",
        icon: ArrowLeftRight,
        children: storeLinks.map((store) => ({
          href: `/transactions/${store.slug}`,
          label: store.label,
          icon: STORE_ICONS[store.slug] ?? Package,
        })),
      },
      {
        // One page, seven store tabs: the row goes straight in, the store is
        // chosen in the middle of the page.
        href: "/maintenance",
        label: "Maintenance",
        icon: Wrench,
      },
      {
        // The row opens the reports, one route each, so the trail on the left
        // always names the report being read.
        href: "/reports",
        label: "Reports",
        icon: ScrollText,
        children: REPORT_SECTIONS.map((report) => ({
          href: `/reports/${report.slug}`,
          label: report.label,
          icon: REPORT_ICONS[report.slug] ?? ScrollText,
        })),
      },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
]

export function BrandMark({ width = 200 }: { width?: number }) {
  return (
    <Image
      src={logo}
      alt="Shine Balloon Safaris"
      priority
      className="h-auto"
      style={{ width, height: "auto" }}
    />
  )
}

export function SidebarBody({
  onNavigate,
  onHide,
}: {
  onNavigate?: () => void
  onHide?: () => void
}) {
  const pathname = usePathname()
  const { stores } = useStore()
  const sections = navSections(orderedStores(stores))
  // A sub-menu is open wherever its section is open, unless the operator has
  // said otherwise since. Keeping the override in state means no effect has to
  // chase the pathname, and a section the user collapsed stays collapsed.
  // Only one section is expanded at a time, so only its children add height.
  // Rows keep their full padding; a short window scrolls the nav with a thin
  // bar instead of squeezing the rows together.
  const [overrides, setOverrides] = React.useState<Record<string, boolean>>({})

  return (
    <div className="flex h-full w-[200px] flex-col bg-white">
      <div className="flex shrink-0 items-center justify-center px-4 pt-3 pb-2">
        <BrandMark width={92} />
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto px-2 py-2 [scrollbar-width:thin] [scrollbar-color:#e2e8f0_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-200 hover:[&::-webkit-scrollbar-thumb]:bg-slate-300 [@media(max-height:660px)]:py-1">
        {sections.map((section) => (
          <div key={section.label} className="mb-3 last:mb-0">
            <div className="flex items-center gap-1 px-2 pb-1">
              <button
                type="button"
                className="flex size-6 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Hide sidebar"
                onClick={onHide}
              >
                <Menu className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              </button>
              <p className="text-[10px] font-normal tracking-wide text-slate-400 uppercase">
                {section.label}
              </p>
            </div>
            {/* Every row keeps room around it; when the window is too short
                for the whole menu, the nav scrolls rather than compressing. */}
            <div className="mt-1 flex flex-col gap-2.5 pl-6 [@media(max-height:660px)]:gap-2">
              {section.items.map((item) => {
                const Icon = item.icon
                const childActive = item.children?.some((child) => pathname === child.href) ?? false
                // A group is lit while one of its sections is open; a plain
                // entry is lit by its own path.
                const active = item.children
                  ? childActive
                  : item.href === "/dashboard"
                    ? pathname === item.href
                    : pathname === item.href || pathname.startsWith(`${item.href}/`)
                const expanded = overrides[item.href] ?? active
                const rowClass = cn(
                  "flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-[11px] font-normal transition-colors duration-200",
                  active
                    ? "bg-emerald-600 text-white"
                    : "text-slate-500 hover:bg-emerald-50 hover:text-emerald-700",
                )
                // Opening a section closes the others, so its sub-menus are the
                // only ones on screen and the list stays predictable.
                const toggle = () =>
                  setOverrides(() => {
                    const next: Record<string, boolean> = {}
                    for (const entry of sections[0].items) next[entry.href] = false
                    if (!expanded) next[item.href] = true
                    return next
                  })

                return (
                  <div key={item.href} className="flex flex-col gap-3 [@media(max-height:660px)]:gap-2">
                    <div className="flex items-center gap-1">
                      {item.children ? (
                        // A group has no page to open, so the whole row is the
                        // control that shows or hides its sections.
                        <button
                          type="button"
                          onClick={toggle}
                          aria-expanded={expanded}
                          aria-label={`${expanded ? "Hide" : "Show"} ${item.label} sections`}
                          className={cn(rowClass, "text-left")}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                          <span className="truncate">{item.label}</span>
                          <span className="ml-auto flex size-4 shrink-0 items-center justify-center">
                            {expanded ? (
                              <Minus className="h-3 w-3" strokeWidth={2} />
                            ) : (
                              <Plus className="h-3 w-3" strokeWidth={2} />
                            )}
                          </span>
                        </button>
                      ) : (
                        <Link
                          href={item.href}
                          onClick={onNavigate}
                          aria-current={active ? "page" : undefined}
                          className={rowClass}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      )}
                    </div>
                    {item.children && expanded ? (
                      <div className="nav-reveal ml-3 flex flex-col gap-1.5 border-l border-slate-200 pl-2">
                        {item.children.map((child) => {
                          const isCurrent = pathname === child.href
                          const ChildIcon = child.icon
                          return (
                            <Link
                              key={child.href}
                              href={child.href}
                              onClick={onNavigate}
                              aria-current={isCurrent ? "page" : undefined}
                              className={cn(
                                // 12px above and below every child, in every
                                // window: the pitch stays comfortable even
                                // where the nav has to scroll.
                                "flex items-center gap-2 rounded-md px-2 py-3 text-[11px] leading-tight font-normal transition-colors duration-200 [@media(max-height:660px)]:text-[10px]",
                                isCurrent
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "text-slate-500 hover:bg-emerald-50 hover:text-emerald-700",
                              )}
                            >
                              <ChildIcon className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                              <span className="truncate">{child.label}</span>
                            </Link>
                          )
                        })}
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="shrink-0 border-t border-slate-200 bg-white px-2 py-2">
        <div className="flex flex-col gap-3 pl-6">
        <p className="flex h-7 items-center gap-2 rounded-lg px-2 text-[11px] font-normal text-slate-500">
          <Headset className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          Support Ticket
        </p>
        <DropdownMenu>
          <DropdownMenuTrigger className="flex h-7 w-full items-center gap-2 rounded-lg px-2 text-left text-[11px] font-normal text-slate-500 transition-colors duration-200 outline-none hover:bg-emerald-50 hover:text-emerald-700 data-popup-open:bg-emerald-50 data-popup-open:text-emerald-700">
            <Phone className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            +255 764068763
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="flex min-w-[168px] flex-col gap-1">
            <DropdownMenuItem
              className="text-[11px] font-normal text-slate-700"
              onClick={() => {
                window.location.href = "tel:+255764068763"
              }}
            >
              <Phone className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              Call
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-[11px] font-normal text-slate-700"
              onClick={() => {
                window.open("https://wa.me/255764068763", "_blank", "noopener,noreferrer")
              }}
            >
              <MessageCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              Text on WhatsApp
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        </div>
      </div>
    </div>
  )
}
