# Coordinated synthetic snapshot seam

Session3 agreed to this optional callback and clear semantics before implementation. Existing public V2 props/exports remain; `onSnapshot?: SnapshotListener` is additive on ProviderHoleMap and CourseGroupDemo. Core exports `CourseExplorerSnapshot` and `SnapshotListener`. No Watch source or host worktree is changed.

Event fields: schema1; kind snapshot|clear; classification SYNTHETIC; courseId; teeId? (demo passthrough preserves string/number); hole1..18; mode live|preview; distanceMeters number|null; unit yd|m; sampledAt; sourceExpiresAt; targetSelected; optional reason unavailable|expired|invalid|transition|unmount. No coordinates, geometry, image, member ID or provider payload. Missing is null, never an invented zero. A genuine zero distance remains zero.

Only demo=true + DEMO-prefixed course identity + CC0 fixture license publishes. Real STRACKA/OSM data cannot publish this event. Do not use a DEMO flag to relabel licensed records. No authenticated recipient or Watch transport is implied by receiving an event.

Clear synchronously before actual mode/course/tee/hole transitions, on invalid/stale/missing fix, source expiry/missing geometry and unmount. Same-mode/hole selection remains a no-op. Normal target movement replaces the prior observation. No geometry/source may be retained through a clear.

Preview sampledAt is the last explicit start/target gesture time. Live-test sampledAt is the injected synthetic observation timestamp. Clock ticks, rerenders, zoom/Fit and panel changes must not renew it. The demo's fake observation changes only on explicit GPS or selection actions; render ticks no longer fabricate a fresh observation. A ready fixture can therefore become stale and needs a fresh explicit fixture action.

Session3 owns authenticated owner/project gating, revisions, blur/logout/account-switch clearing, connection state and a shorter30second display TTL capped by source expiry. Source GPS freshness20m/15seconds remains independent and stricter where appropriate. Host converts meters to yards once for its current yd-only adapter; unit is presentation preference, not a different underlying measurement. Do not start Watch GPS, Health/workout or background tracking. Real/licensed Watch payloads remain gated.

The callback is committed independently from layout changes for separate review. Immutable V2 ZIP/source pin remains untouched. Session3 must retain HostPresentation adapters and rerun its host tests before importing. No sign/install/deploy or reactivation of the unmounted Watch panel is performed here.

Final layout refinement: replacing a listener does not re-publish a numeric observation or create a parent-state render loop. Transition clears retain the last actual observation time. Hosts must process authenticated/revision-current clear events even if their original sampledAt is old or an invalid-clock clear has timestamp0; do not let a freshness filter preserve an old yardage.

For CourseGroupDemo snapshots with no selected target, sampledAt may be the explicit fixture selection/observation action time so a new hole is observable before a target is chosen. Numeric-distance timestamps remain their original measurement observation. This is state captured by a user action, never refreshed from render ticks.
