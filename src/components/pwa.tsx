"use client";
// Installable app: registers the service worker and offers "Install" where the browser allows it.
// Android/desktop Chrome fire `beforeinstallprompt`; iPhone needs Share > Add to Home Screen.
import { Download, Share, SquarePlus } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Sheet } from "./ui";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    emit();
  });
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

function useInstallState(): "installed" | "prompt" | "ios" | "none" {
  return useSyncExternalStore(
    subscribe,
    () => {
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as { standalone?: boolean }).standalone === true;
      if (standalone) return "installed";
      if (deferred) return "prompt";
      return /iphone|ipad|ipod/i.test(navigator.userAgent) ? "ios" : "none";
    },
    () => "none",
  );
}

export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
  }, []);
  return null;
}

/** Small "Install" button; renders nothing when the app is installed or can't be installed. */
export function InstallButton({ label = "Install" }: { label?: string }) {
  const state = useInstallState();
  const [iosHelp, setIosHelp] = useState(false);
  if (state === "installed" || state === "none") return null;
  const install = async () => {
    if (state === "ios") return setIosHelp(true);
    const e = deferred;
    if (!e) return;
    await e.prompt();
    await e.userChoice.catch(() => null);
    deferred = null;
    emit();
  };
  return (
    <>
      <button onClick={install} className="btn-ghost btn-sm" aria-label="Install TripSplit as an app">
        <Download className="size-4" /> <span className="hidden sm:inline">{label}</span>
      </button>
      <Sheet open={iosHelp} onClose={() => setIosHelp(false)} title="Add TripSplit to your Home Screen">
        <ol className="space-y-3 pb-3 text-[15px]">
          <li className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-xl bg-surface">
              <Share className="size-5 text-brand-600" />
            </span>
            Tap the Share button in Safari&apos;s toolbar.
          </li>
          <li className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-xl bg-surface">
              <SquarePlus className="size-5 text-brand-600" />
            </span>
            Choose Add to Home Screen, then Add.
          </li>
        </ol>
        <p className="pb-2 text-sm text-ink-2">
          TripSplit then opens full screen like an app, and expenses you add offline sync when you&apos;re back online.
        </p>
      </Sheet>
    </>
  );
}
