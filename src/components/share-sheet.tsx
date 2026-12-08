"use client";
import { Check, Copy, Share2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { toast } from "sonner";
import { useTrip } from "./trip-context";
import { Sheet } from "./ui";

export function ShareSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { trip } = useTrip();
  const [copied, setCopied] = useState<"link" | "code" | null>(null);
  if (!trip || !open) return null;
  const origin = window.location.origin; // sheet only renders client-side after a user action
  const link = `${origin}/join/${trip.joinCode}`;
  const text = `Join our trip “${trip.name}” on TripSplit: ${link} (code ${trip.joinCode})`;

  const copy = async (what: "link" | "code") => {
    try {
      await navigator.clipboard.writeText(what === "link" ? link : trip.joinCode);
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      toast.error("Copy failed. Select the text manually.");
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Invite your group">
      <div className="space-y-5 pb-3">
        <div className="flex flex-col items-center gap-4 rounded-2xl bg-surface p-5 sm:flex-row">
          <div className="rounded-xl bg-white p-2.5 shadow-card">
            <QRCodeSVG value={link || trip.joinCode} size={120} fgColor="#16142b" />
          </div>
          <div className="text-center sm:text-left">
            <p className="text-sm text-ink-2">Join code</p>
            <button
              onClick={() => copy("code")}
              className="mt-1 font-mono text-3xl font-bold tracking-[0.25em] text-brand-700"
            >
              {trip.joinCode}
            </button>
            <p className="mt-1 text-xs text-ink-3">Scan, tap the link, or enter the code on the home page.</p>
          </div>
        </div>
        <div className="flex gap-2">
          <input
            readOnly
            value={link}
            className="input font-mono text-[13px]"
            onFocus={(e) => e.target.select()}
            aria-label="Invite link"
          />
          <button className="btn-outline shrink-0" onClick={() => copy("link")}>
            {copied === "link" ? <Check className="size-4 text-green-600" /> : <Copy className="size-4" />}
            {copied === "link" ? "Copied" : "Copy"}
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <a
            className="btn h-11 bg-[#25D366] text-white hover:brightness-95"
            href={`https://wa.me/?text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noreferrer"
          >
            WhatsApp
          </a>
          <button
            className="btn-primary"
            onClick={() =>
              navigator.share ? navigator.share({ title: trip.name, text, url: link }).catch(() => {}) : copy("link")
            }
          >
            <Share2 className="size-4" /> Share…
          </button>
        </div>
        <p className="text-xs text-ink-3">People who join mid-trip are automatically excluded from earlier expenses.</p>
      </div>
    </Sheet>
  );
}
