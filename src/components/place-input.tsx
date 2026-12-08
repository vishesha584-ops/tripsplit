"use client";
import clsx from "clsx";
import { MapPin } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { searchPlaces, type LatLng, type Place } from "@/lib/geo";
import { Spinner } from "./ui";

export interface PlaceValue {
  name: string;
  lat: number | null;
  lng: number | null;
  label: string | null;
}

/**
 * Text input with place suggestions (Photon). Typing changes the name and clears the pin;
 * picking a suggestion sets the pin. If the service is unavailable it behaves like a plain input.
 */
export function PlaceInput({
  id,
  value,
  onChange,
  near,
  placeholder,
  autoFocus,
  required,
  icon,
}: {
  id?: string;
  value: PlaceValue;
  onChange: (v: PlaceValue) => void;
  near?: LatLng | null;
  placeholder?: string;
  autoFocus?: boolean;
  required?: boolean;
  icon?: React.ReactNode;
}) {
  const listId = useId();
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const [query, setQuery] = useState<string | null>(null); // only set while the user is typing
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const nearLat = near?.lat ?? null;
  const nearLng = near?.lng ?? null;
  useEffect(() => {
    if (query === null || query.trim().length < 2) return;
    const bias = nearLat !== null && nearLng !== null ? { lat: nearLat, lng: nearLng } : null;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await searchPlaces(query, bias, ctrl.signal);
        setResults(r);
        setActive(r.length ? 0 : -1);
        setOpen(true);
      } catch {
        setResults([]); // service unavailable: plain text input still works
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 280);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, nearLat, nearLng]);

  const pick = (p: Place) => {
    onChange({ name: p.name, lat: p.lat, lng: p.lng, label: p.label || null });
    setOpen(false);
    setQuery(null);
  };

  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3">
        {icon ?? <MapPin className="size-4" />}
      </span>
      <input
        id={id}
        className="input pr-9 pl-9"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        autoFocus={autoFocus}
        required={required}
        placeholder={placeholder}
        maxLength={60}
        value={value.name}
        onChange={(e) => {
          onChange({ name: e.target.value, lat: null, lng: null, label: null });
          setQuery(e.target.value);
        }}
        onFocus={() => results.length && setOpen(true)}
        onBlur={() => (blurTimer.current = setTimeout(() => setOpen(false), 150))}
        onKeyDown={(e) => {
          if (!open || !results.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % results.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a - 1 + results.length) % results.length);
          } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault();
            pick(results[active]);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      <span className="absolute top-1/2 right-3 -translate-y-1/2">
        {loading ? (
          <Spinner className="size-4 text-ink-3" />
        ) : value.lat !== null ? (
          <span
            className="block size-2.5 rounded-full bg-pos"
            title="Pinned on the map"
            aria-label="Pinned on the map"
          />
        ) : null}
      </span>
      {open && results.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-12 z-40 overflow-hidden rounded-xl border border-line bg-white shadow-pop"
        >
          {results.map((r, i) => (
            <li key={`${r.name}-${r.lat}-${r.lng}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(r)}
                onMouseEnter={() => setActive(i)}
                className={clsx("flex w-full items-start gap-2.5 px-3 py-2.5 text-left", i === active && "bg-surface")}
              >
                <MapPin className="mt-0.5 size-4 shrink-0 text-brand-500" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{r.name}</span>
                  {r.label && <span className="block truncate text-xs text-ink-3">{r.label}</span>}
                </span>
              </button>
            </li>
          ))}
          <li className="px-3 py-1.5 text-right text-[10px] text-ink-3">Search by Photon, data © OpenStreetMap</li>
        </ul>
      )}
    </div>
  );
}
