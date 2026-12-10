# Accessibility Verification Notes (WCAG 2.2 AA Target)

## Verified Measures
- **Landmarks & Document Structure**: Every page renders a single `<h1>`, logical heading hierarchy (`h1` -> `h2` -> `h3`), `<header>`, `<nav>`, `<main>`, and a keyboard-accessible `"Skip to content"` link in `app/layout.tsx`.
- **Forms & Error Handling**: Every input has an explicit `<label htmlFor="...">` (verified via `eslint-plugin-jsx-a11y` `label-has-associated-control` set to `"error"`). Validation and server errors use `role="alert"` and `aria-describedby` linking inputs to error messages.
- **Live Regions**: Notification updates, handover confirmations, QR issuance, and live `agent_logs` timeline feeds announce changes via `aria-live="polite"`.
- **Keyboard & Focus Management**: All interactive elements expose visible `focus-visible` rings and minimum `44px` touch targets. Dropdown menus (`NotificationBell`, `Navbar` user menu, and mobile drawer) close on `Escape` and return focus to their trigger buttons.
- **Map & Chart Alternatives**:
  - `LocationPicker` provides editable `Latitude` and `Longitude` numeric inputs alongside the `"Use my GPS"` button so coordinates can be entered without pointer dragging.
  - Every chart and the hotspot map on `/dashboard` includes a descriptive `aria-label` and a `"View as table"` toggle rendering an HTML `<table>`.
- **Color & Motion**: Status indicators combine color with explicit text labels or checkmarks; `@media (prefers-reduced-motion: reduce)` disables animations and transitions in `app/globals.css`.

## How to Re-Check Manually
1. Run `npm run lint` to execute all `jsx-a11y` static rules (`0` errors/warnings expected).
2. Keyboard walkthrough: press `Tab` from page load to confirm `"Skip to content"` appears, navigate through navbar links, press `Enter` on the notification bell and user menu, then press `Escape` to verify focus returns to the trigger.
3. Screen reader / forms check: submit empty forms on `/login`, `/signup`, `/report/found`, and `/scan` to confirm `role="alert"` messages are announced and linked via `aria-describedby`.
4. Dashboard check: visit `/dashboard` and toggle `"View as table"` on each chart and the hotspot map.
5. Reduced motion check: enable *"Reduce motion"* in OS accessibility settings (or DevTools Rendering -> `prefers-reduced-motion: reduce`) and verify transitions do not animate.
