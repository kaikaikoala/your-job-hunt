# Frontend State

_Save this file to `docs/Frontend State.md` in the project root._

---

# Plan: Disable EmailSyncButton while a sync is running

## Context

`EmailSyncButton` is a standalone quick-action button used in the main dashboard (not inside `EmailSettingsPage`). The goal is for it to stay disabled for the entire duration a sync is running — not just during the POST request that starts the sync.

**Current bug:** `handleSync` sets state to `"syncing"`, fires the POST, then `finally` immediately resets to `"idle"`. This means:
1. The button re-enables as soon as the POST returns (~instant), not when the sync finishes.
2. If a sync was started from `EmailSettingsPage`, the button shows "idle" when it should show "syncing".

---

## React State Hook Decision Framework

Before picking a hook, answer three questions:

### 1. Where does this value live?
| Value source | Hook to use |
|---|---|
| Server (can change without user action) | `useQuery` / `useMutation` |
| Client-only UI interaction | `useState` |

**Never** use `useState` to mirror server truth — the server is the source of truth and `useState` creates a stale shadow that diverges. The current `SyncButtonState` enum is this mistake: `"syncing"` is not a UI concept, it's a server status.

### 2. Can it be derived?
If a value can be computed from existing state or query data, compute it inline — no hook. Add a hook only when derivation is impossible.

- `isSyncing = activeSyncId !== null` ✓ derived, no extra hook
- `isConfigured = emailSettings !== null` ✓ derived, no extra hook
- `activeSyncId` ✗ can't be derived — it's the client-held reference that enables polling → `useState` is correct here

### 3. How wide is the scope?
| Scope | Pattern |
|---|---|
| Single component | Local `useState` |
| Parent + a few children | Lift to parent, pass via props |
| Independent components needing the same server data | Shared React Query key — any component using the same `queryKey` gets the same cached data |

`EmailSyncButton` is designed to be self-contained (no parent wires it up), so we keep state local rather than adding a prop. The React Query cache naturally de-dupes the polling query if both `EmailSettingsPage` and `EmailSyncButton` happen to be mounted simultaneously.

### Applying the rules here
| State | Old approach (wrong) | New approach (correct) |
|---|---|---|
| Is email configured? | `useState("not-configured")` set once on mount | derive from `fetchEmailSettings` query result |
| Is sync running? | `useState("syncing")` set on POST response | derive from `syncStatus?.status === "running"` |
| Which sync to poll? | not tracked | `useState<string \| null>(activeSyncId)` |
| Pre-existing running sync? | not checked | check `fetchEmailSyncs()` on mount |

---

## Implementation Plan

### Step 0 — Save plan to docs

Copy this document to `docs/Frontend State.md`.

### File to change: `frontend/src/hunt-dashboard/EmailSyncButton.tsx`

**Step 1 — Replace `SyncButtonState` enum with two orthogonal states**

Remove:
```ts
type SyncButtonState = "not-configured" | "idle" | "syncing";
const [state, setState] = useState<SyncButtonState | null>(null);
```

Add:
```ts
const [ready, setReady] = useState(false);
const [configured, setConfigured] = useState(false);
const [activeSyncId, setActiveSyncId] = useState<string | null>(null);
```

**Step 2 — Mount effect: check settings AND pre-existing running sync**

Replace the existing single-fetch effect (lines 56–60) with one that also checks `fetchEmailSyncs()`:

```ts
useEffect(() => {
  Promise.all([fetchEmailSettings(), fetchEmailSyncs()])
    .then(([settings, syncs]) => {
      setConfigured(settings !== null);
      const running = syncs.find((s) => s.status === "running");
      if (running) setActiveSyncId(running.syncId);
    })
    .catch(() => setConfigured(false))
    .finally(() => setReady(true));
}, []);
```

Import `fetchEmailSyncs` and `fetchEmailSync` from `../api/emailSettings`.

**Step 3 — Add React Query polling (same pattern as EmailSettingsPage lines 59–72)**

```ts
const { data: syncStatus } = useQuery({
  queryKey: ["emailSync", activeSyncId],
  queryFn: () => fetchEmailSync(activeSyncId!),
  enabled: activeSyncId !== null,
  refetchInterval: (query) =>
    query.state.data?.status === "running" ? 2000 : false,
});

useEffect(() => {
  if (syncStatus && syncStatus.status !== "running") {
    setActiveSyncId(null);
  }
}, [syncStatus]);
```

**Step 4 — Fix `handleSync` to capture `syncId`**

Replace the existing handler (lines 62–72):

```ts
const handleSync = async () => {
  try {
    const { syncId } = await startEmailSync();
    setActiveSyncId(syncId);
    await onSync?.();
  } catch {
    // no-op
  }
};
```

Remove the `setState("syncing")` / `finally { setState("idle") }` pattern entirely.

**Step 5 — Rewrite the render block using derived state**

```ts
if (!ready) return null;
if (!configured) return renderNotConfigured(() => navigate("/email-settings"));
if (activeSyncId !== null) return renderSyncing();
return renderIdle(handleSync);
```

The `switch` over `SyncButtonState` is deleted.

**Step 6 — Add `useQuery` import**

```ts
import { useQuery } from "@tanstack/react-query";
```

---

## Critical files

- `frontend/src/hunt-dashboard/EmailSyncButton.tsx` — only file changed
- `frontend/src/hunt-dashboard/EmailSettingsPage.tsx` — reference for the polling pattern (no changes needed)
- `frontend/src/api/emailSettings.ts` — provides `fetchEmailSyncs`, `fetchEmailSync`, `startEmailSync` (no changes needed)

---

## Verification

1. Start a sync from `EmailSettingsPage` → navigate to the main dashboard → confirm `EmailSyncButton` shows "Syncing…" (disabled) and eventually re-enables when status reaches `"completed"` or `"failed"`.
2. Refresh the main dashboard while a sync is in progress → confirm the button initialises as disabled (the mount effect detects the pre-existing running sync).
3. Start a sync from `EmailSyncButton` directly → confirm the button stays disabled until the worker finishes, not just until the POST returns.
4. With no email account connected → confirm the button shows "Enable Email" and navigates to `/email-settings`.
