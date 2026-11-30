# SoulFuel meal review — Build 80 design preview

Preview image: `soulfuel-meal-review-build80.png`

This static rendering predates the final photo-header refinement. Its illustrated thumbnail is not used by the app: the live review uses the member's current captured or uploaded photo, or a camera icon if no photo is available. The photo is kept in temporary review state and excluded from diary entries. Nutrition values (steak, green beans, roasted potato; 625 kcal) are sample presentation data, not a provider response or claim that the Build 80 steak/green-bean match is fixed. The production screen uses server-returned USDA nutrition only. Missing values remain visibly unavailable and do not enter totals.

The screen design corresponds to `mobile-app/SoulFuelScreen.tsx`: compact meal header, estimated total, macro bars, editable ingredient rows, collapsed uncertain items, expandable data/privacy details, and a persistent Save Meal action.
