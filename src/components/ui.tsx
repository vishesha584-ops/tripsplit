"use client";
import clsx from "clsx";
import {
  BedDouble,
  Bus,
  Car,
  CircleExclamationPoint,
  Footprints,
  LoaderCircle,
  Motorbike,
  Plane,
  Shapes,
  ShoppingBag,
  Ticket,
  TrainFront,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { Category, Member, TravelMode } from "@/lib/types";
import { useAuth } from "./auth";

export const SLOT_COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];

export const MODE_META: Record<TravelMode, { label: string; Icon: typeof Car; color: string }> = {
  car: { label: "Car / Cab", Icon: Car, color: "#257de0" },
  bus: { label: "Bus", Icon: Bus, color: "#f47230" },
  train: { label: "Train", Icon: TrainFront, color: "#00a888" },
  flight: { label: "Flight", Icon: Plane, color: "#6a4ce2" },
  bike: { label: "Bike / 2-wheeler", Icon: Motorbike, color: "#d28e05" },
  walk: { label: "Walking", Icon: Footprints, color: "#008a17" },
};

export const CATEGORY_META: Record<Category, { label: string; Icon: typeof Car; color: string; bg: string }> = {
  stay: { label: "Stay", Icon: BedDouble, color: SLOT_COLORS[0], bg: "#e8f1fc" },
  food: { label: "Food", Icon: UtensilsCrossed, color: SLOT_COLORS[1], bg: "#fdeee6" },
  transport: { label: "Transport", Icon: Bus, color: SLOT_COLORS[2], bg: "#e0f6f1" },
  activities: { label: "Activities", Icon: Ticket, color: SLOT_COLORS[3], bg: "#fdf3dc" },
  shopping: { label: "Shopping", Icon: ShoppingBag, color: SLOT_COLORS[4], bg: "#fdedf3" },
  other: { label: "Other", Icon: Shapes, color: SLOT_COLORS[5], bg: "#e3f2e6" },
};

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function Avatar({ member, size = 36, ring }: { member?: Pick<Member, "name" | "colorIdx"> | null; size?: number; ring?: boolean }) {
  const color = SLOT_COLORS[(member?.colorIdx ?? 0) % 8];
  return (
    <span
      className={clsx("inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white", ring && "ring-2 ring-white")}
      style={{ width: size, height: size, background: color, fontSize: size * 0.38 }}
      title={member?.name}
    >
      {initials(member?.name ?? "?")}
    </span>
  );
}

export function AvatarStack({ members, max = 4, size = 28 }: { members: Member[]; max?: number; size?: number }) {
  return (
    <div className="flex -space-x-2">
      {members.slice(0, max).map((m) => (
        <Avatar key={m.id} member={m} size={size} ring />
      ))}
      {members.length > max && (
        <span className="inline-flex items-center justify-center rounded-full bg-brand-100 text-brand-700 text-[11px] font-bold ring-2 ring-white" style={{ width: size, height: size }}>
          +{members.length - max}
        </span>
      )}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={clsx("animate-spin", className ?? "size-5")} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("animate-pulse rounded-xl bg-line/70", className)} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-4 p-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-28" />
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-20" />
        <Skeleton className="h-20" />
      </div>
      <Skeleton className="h-16" />
      <Skeleton className="h-16" />
      <Skeleton className="h-16" />
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center px-6 py-12 animate-in">
      <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">{icon}</div>
      <h3 className="text-base font-bold">{title}</h3>
      {body && <p className="mt-1 max-w-xs text-sm text-ink-2">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = "Something went wrong", body, action }: { title?: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center px-6 py-16">
      <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
        <CircleExclamationPoint className="size-7" />
      </div>
      <h3 className="text-base font-bold">{title}</h3>
      {body && <p className="mt-1 max-w-sm text-sm text-ink-2">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Bottom sheet on mobile, centered dialog on desktop. */
export function Sheet({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Move focus into the sheet when it opens and give it back to the opener when it closes.
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    // Fields with autoFocus inside the sheet have already taken focus; keep it there.
    if (!panel.current?.contains(opener)) panel.current?.focus({ preventScroll: true });
    return () => opener?.focus?.({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px] animate-in" onClick={onClose} />
      <div ref={panel} tabIndex={-1} className={clsx("relative flex max-h-[92dvh] outline-none w-full min-w-0 max-w-full flex-col rounded-t-3xl bg-white shadow-pop animate-sheet sm:rounded-3xl sm:animate-in", wide ? "sm:max-w-2xl" : "sm:max-w-lg")}>
        <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-line sm:hidden" />
        <div className="flex items-center justify-between px-5 pt-3 pb-2 sm:pt-5">
          <h2 id={titleId} className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} className="btn-ghost btn-sm -mr-2 !px-2" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-5 pb-4">{children}</div>
        {footer && <div className="border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[] }) {
  return (
    <div className="inline-flex w-full rounded-xl bg-surface p-1 border border-line">
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={clsx(
            "flex-1 h-9 rounded-lg text-[13px] font-semibold transition",
            value === o.value ? "bg-white text-brand-700 shadow-sm" : "text-ink-2 hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Asks for a display name once, before the first collaborative action. */
export function NamePrompt(props: { open: boolean; onDone: () => void; onClose: () => void; title?: string }) {
  return props.open ? <NamePromptInner {...props} /> : null;
}

function NamePromptInner({ open, onDone, onClose, title = "What should friends call you?" }: { open: boolean; onDone: () => void; onClose: () => void; title?: string }) {
  const { name, setName } = useAuth();
  const [val, setVal] = useState(name);
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!val.trim()) return;
          await setName(val);
          onDone();
        }}
        className="space-y-4 pb-2"
      >
        <p className="text-sm text-ink-2">Your name is shown to trip members next to expenses and changes you make.</p>
        <input autoFocus className="input" placeholder="e.g. Aman" value={val} onChange={(e) => setVal(e.target.value)} maxLength={40} />
        <button className="btn-primary w-full" disabled={!val.trim()}>Continue</button>
      </form>
    </Sheet>
  );
}

export function formatDay(iso: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-IN", opts);
}

export function formatDateTime(local: string | null) {
  if (!local) return "";
  const d = new Date(local);
  return isNaN(d.getTime()) ? local : d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function dayNumber(tripStart: string, iso: string) {
  const a = new Date(tripStart + "T00:00:00Z").getTime();
  const b = new Date(iso + "T00:00:00Z").getTime();
  return Math.round((b - a) / 86400000) + 1;
}

export function timeAgo(ts: number) {
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
