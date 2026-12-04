# Guided workout player standard

**Status:** permanent shared mobile platform standard, adopted for consolidated Build 102.

Applies to Tai Chi, Chair Yoga with Miriam, SoulStretch and SoulStrength across every supported workout and difficulty level.

## Shared experience

- Use the shared `VideoOutputControls` for AirPlay selection and the built-in Screen Mirroring instructions. Keep the shared `ProgramBuildInfoLayer` on each program route.
- Keep play/pause, full-screen access, movement navigation, current/upcoming movement and accessible workout progress compact and consistent.
- Allow external video playback on platforms where supported. Keep controls usable with protected, authenticated video sources; do not replace protected URLs with public media links.
- Synchronize narration against that program's authoritative video/workout timeline. Pause video, narration and progress together; resume only after an explicit member action when the member intentionally paused or left the app.
- Any asynchronous media readiness, interruption recovery or playback retry must check the current workout state and explicit pause intent before issuing a play command.
- Retain each program's approved workout catalog, exact movement order, loop counts, narration and access/entitlement checks. Do not merge or regenerate content to achieve visual consistency.

## Integration boundary

Playback engines may remain program-specific where timing contracts differ. Shared controls, external-output behavior, title/progress presentation and pause rules are the product standard. Member screens must not expose Development diagnostics.

## Acceptance

Before a consolidated physical build, run focused playback and catalog regressions for all four programs. Physical acceptance must verify protected video continuity, narration synchronization, intentional pause/resume, full-screen behavior, AirPlay and Screen Mirroring on an authorized device. Source wiring and automated tests alone do not prove route compatibility for a particular protected stream/provider.
