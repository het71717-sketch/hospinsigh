# Project memory

## Product intent & audience

- Hospital feedback platform ("Avron" branded, PWA installable as "Avron Insights" / short name "Avron") with patient-facing appointment/booking flow, patient details form with department selection and doctor list filtered by department
- Feedback forms for IPD/OPD patients, complaints, staff feedback, patient visits, Excel-based patient visit import
- Admin area with sign-in and granular staff permissions; tablet feedback flow for in-person data capture (voice recording optional)
- Multi-language support: English / हिंदी / ગુજરાતી, choice carries through entire feedback session (questions, buttons, validation, thank-you)
- Data loaded via parallel queries (`Promise.all`)

## Brand personality & voice

- Beautiful, non-cookie-cutter design intended for production use
- Pixel Pioneer credit ("Developed by Pixel Pioneer", clickable email) on login, dashboard footers, patient visits, import, tablet interface, and thank-you screens — Avron logo remains primary identity

## Visual design & UX direction

- **Theme:** Full dark mode support across all pages — backgrounds, containers, headers, labels, inputs, panels, messages, confirm screens
- **Forms:**
  - Shared `input-base` class for consistent input styling (dark mode + min-width)
  - `pl-12` on inputs/selects with leading icons, `pr-12` with trailing icons (prevents overlap)
  - Responsive padding: `p-4 sm:p-8`-style patterns on containers
- **Layout:** Mobile-first responsive — button rows stack `flex-col sm:flex-row`
- **Stack:** Next.js, Tailwind CSS, shadcn/ui, Lucide React icons for all icons/logos
- **PWA branding:** Square app icons generated from the Avron Medical logo (logo padded onto white square with margins, multiple sizes) so Android/iOS home screens render it readable rather than cropped/shrunk; favicon and Apple touch icon use the same icons

## Decisions, constraints & rationale

- Database: Supabase — connected, all 28 migrations applied; service-role key injected by platform at runtime; local `.env` template in place
- Live data confirmed: 10 departments, 8 doctors, 5 feedback forms (2 published, 11 questions), plus responses, complaints, patient visits, imports, audit logs, settings tables
- Feedback submission logic fixed in database (not UI) to accept any ward name from imported records while keeping room-number checks for standard wards; OPD feedback needs no ward info
- Form loader filters to published patient forms only; doctor optional for imported patients; forms ordered by configured order with correct total question count
- Mic recorder handles denied permission, missing mic, non-HTTPS, browser differences with specific messages; selects best supported audio format; **HTTPS required for tablet recording**
- Staff access: "View Patient Visits" and "View Excel Import" are grantable permissions; admins keep full access; enforced at database level
- Manifest app name "Avron Insights" (short name "Avron") retained; icon references updated across manifest, favicon metadata, and service worker; already-installed PWA instances may cache the old icon until the app is removed and re-added
- "use client" directive required on components using `useState`/`useEffect`; avoid hydration mismatch (`class`/`style` attributes)
- No additional UI/theme/icon packages beyond shadcn/ui and Lucide React unless requested

## Open questions & assumptions

- Seed/row-level data contents verified only at table-count level
- Admin auth details (roles, RLS behavior in practice) not yet exercised end-to-end
- User pending on-device verification: full tablet pass (imported IPD/OPD → each language → submit with/without recording) over HTTPS
- New PWA icons not yet visually verified on an actual installed device