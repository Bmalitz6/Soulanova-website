# Individual-hole geographic annotation correction

Session 3, 2026-11-19. Existing authoritative Outline-Interruption-Review worktree and branch, Metro 8086 only. Implementations `10078c1`, `62d2f62`, final `c4e2ae8`. Installed native `910b4a7` unchanged. Cached Stony Ford source only: zero provider requests, grants, credits, native builds or Production changes.

## Corrected behavior

The previous pixel overlay was measured only at camera completion, leaving old pixel boxes and leaders visible during gestures. A stationary-camera projection epoch now invalidates pending async results on pan/zoom/rotation/refit. Old boxes hide during transitions; completion reprojects every anchor through the actual native SDK. Per-anchor geographic identity also prevents a moved Touch Target from retaining its old pixel label. Native dragging hides annotations until release; gestures and native target/golfer markers remain intact.

Compact 64-point cards replace 76-point cards with shorter 14-point rows: approximately 36–38% less area for typical cards, with font scaling retained. Unavailable/nonfinite rows and empty boxes are omitted. Collision placement preserves native attribution, keeps leaders <=52 points and withholds labels rather than overlapping them. An approach reference is deprioritized when actual hazard annotations compete for map space. Accepted headers, discovery, course access classification, tee choices, Hole List/thumbnails and navigation are unchanged.

## Actual mapped hazards, not invented targets

Only exact selected-hole STRACKA `WaterTrace` and `BunkerTrace` source chains are consumed. FairwayMapper mapped surfaces and their attribution remain intact; no new provider/source acquisition. Forward aiming direction uses the selected Touch Target or verified green reference, with an explicit fresh-GPS or tee-preview origin. Relevant nearby trace segments can supply calculated To distances. Carry is calculated only to the far ray intersection of one exactly closed, simple, nondegenerate source chain with an unambiguous outside-to-inside/outside crossing. Open, tangent, collinear, inside-origin or ambiguous cases never establish carry. No chains/rings are unioned or forcibly closed; no inner/outer topology is inferred. All distances are computed locally in yards and anchored to the actual calculated mapped-edge point.

Hazard cards carry `≈`; shared text explicitly says `Soulanova-calculated mapped edges`. The information area explains that these are mapped-boundary estimates, not provider-published yardages or guaranteed hazard clearance. A green reference is not a pin or verified front/center/back measurement. No missing geometry or source semantics are fabricated.

Actual GPS far from both selected-hole references is labeled Remote GPS and cannot recommend a club. Explicit tee preview remains separately labeled and can use the existing member's actual saved carries. No club values or customer fixtures were injected.

## Evidence and scope

- Cached Stony Ford Hole 1 physically showed one water annotation and two bunker annotations together, including one supported calculated far-boundary/carry label. Four compact cards were visible after collision refinement; no new download.
- Actual physical iPhone native SDK pan, zoom and rotation checks: annotations hidden during movement; 3/3/3 visible after settlement; measured maximum native projected-anchor error 0/0/0 pixels. An earlier pan moved cards out of placement and was not counted as a pass; final smaller-pan settled check passed. This is a real-device SDK/event check, not owner finger/visual approval.
- Actual native target drag handler executed, then the same camera checks passed. The member had 12 actual personal clubs loaded from existing memberBag; remote native GPS correctly withheld recommendations, while explicit verified tee preview produced an estimate and both local target/reference legs. No personalized distances or coordinates exported into documentation/AI.
- Later inspector commands timed out before final owner-style reopen/Next/Previous confirmation. No device rebuild, forced reset or paid retry was attempted. Final owner finger/visual acceptance, including automatic fit when changing holes, remains pending; normal cached access and original retention deadlines are preserved.
- Final 789/789 JavaScript tests, TypeScript and full-app ESLint PASS. Synthetic tests cover per-chain ray intersections, open/inside/tangent/self-intersecting/remote/expired cases, camera-epoch races, account/location controls and all existing regressions. iOS/Android exports recorded in delivery evidence.

## Owner review

Open existing Soulanova -> SoulGolf -> New Round -> Stony Ford -> Hole 1 (uses encrypted cache). Pan, pinch and rotate: cards may hide during motion and must reappear attached to their points. Review `≈` water/bunker cards. Tap/drag a target, compare Remote GPS with explicit Preview, clear the target, and change holes with Next/Previous to confirm automatic framing. No provider retrieval or pairing is required.
