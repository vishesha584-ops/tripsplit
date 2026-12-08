import { Logo } from "./brand";

export function SetupNotice() {
  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-xl px-4 py-16 outline-none">
      <Logo />
      <div className="mt-6 card p-6">
        <h1 className="text-xl font-bold">Connect Firebase to get started</h1>
        <p className="mt-2 text-sm text-ink-2">
          TripSplit stores trips in Cloud Firestore for real-time sync. Copy{" "}
          <code className="rounded bg-surface px-1">.env.example</code> to{" "}
          <code className="rounded bg-surface px-1">.env.local</code>, fill in your Firebase web config, enable
          Anonymous (and optionally Google) sign-in, and deploy{" "}
          <code className="rounded bg-surface px-1">firestore.rules</code>.
        </p>
      </div>
    </main>
  );
}
