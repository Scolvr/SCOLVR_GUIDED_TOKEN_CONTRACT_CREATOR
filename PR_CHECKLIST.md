# PR Checklist

- [ ] Header is full-width; Dash logo in the top-left is NOT clickable.
- [ ] The step path is textual, clean, evenly spaced left-to-right; labels are not interactive.
- [ ] Each step shows a [Valid]/[Invalid] pill once touched; no pill when untouched.
- [ ] The page is full-bleed; no “window” card wrapper; mobile-first layout with sticky header and bottom actions.
- [ ] Strict progression: cannot advance until current step is Valid; cannot jump ahead.
- [ ] State and pills persist across reload via localStorage.
- [ ] Server /api/validate returns correct validity for steps and enforces TokenConfigurationV0 + DistributionFunction constraints (min ≤ max, default 128 intervals, max_supply ≥ base_supply).
- [ ] Follows the Codex Agent Runbook (no frameworks; accessibility and tests in place).

ACCEPTANCE CHECKLIST 
	•	Header shows text labels: Naming, Permissions, Distribution, Advanced, Registration — tinted, spaced, progression implied, not clickable.
	•	Naming screen: exact title, placeholder “Mega Awesome Token”, no Back button, validation and microcopy as specified.
	•	Next from Naming jumps directly to Registration (v0 scope).
	•	Registration screen presents three options with the specified descriptions and behaviors.
	•	Mobile option can render a series of QR codes from a chunked JSON payload.
	•	DET option shows deterministic JSON with field names aligned to the uploaded specs.  ￼  ￼
	•	Self‑registration route exists on backend as a stub and enforces supply constraints.  ￼
	•	Light/dark modes render readably; progress labels keep tints.
	•	Keyboard and screen reader navigation verified.

    General
	•	Follows the Codex Agent Runbook (no frameworks; small verified increments; error playbooks; CI gates).
	•	Full‑bleed layout: app fills the entire viewport (no “window-in-window” card look).
	•	Dash logo fixed at top-left, not clickable (no <a>, default cursor).

Header / Path
	•	Non-clickable, left‑to‑right step path: Naming · Permissions · Distribution · Advanced · Registration.
	•	Each label has a distinct, subtle tint; “Advanced” appears toward the right; spacing suggests progression.
	•	A faint baseline line visually connects steps (progression cue).
	•	Status pills next to each label show “Valid” or “Invalid” (no pill when untouched). Changes are announced via aria-live="polite".

Wizard Flow & State
	•	Strict progression: can’t advance until current step is Valid; can’t jump ahead; Back is hidden on first step.
	•	Deep links or manual URL changes redirect to the first invalid step.
	•	Wizard state (active step, validity per step, form values) persists in localStorage and restores on reload.

Screens (v0 scope + behaviors)
	•	Naming screen: exact title; placeholder “Mega Awesome Token”; validation (trim; 2–64 chars); Next enabled only when valid.
	•	Registration screen: options
	•	Mobile (QR series) → button to preview a sequence of QR codes for the payload.
	•	Dash Evo Tool (DET) → deterministic JSON preview with copy.
	•	Identity & Private Key (not recommended) → warning badge; no real key handling.
	•	Top path labels remain non-interactive; Back from Registration returns to Naming.

QR & DET
	•	QR chunking uses UTF‑8 length; ~800 chars per part; each chunk wraps {id, seq, total, checksum} and is base64url encoded; property‑based tests prove lossless reassembly (incl. emoji).
	•	DET JSON shape is stable and deterministic:
{ "version": 0, "token": { "name": "...", "configuration": { ... } }, "meta": { "createdAt": "...", "id": "...", "source": "Dash Token Wizard v0" } } with fixtures for common distributions and recipients.

Backend & Validation
	•	Endpoints exist:
POST /api/payload, GET /api/payload/:id/qrs?maxChars=800, GET /api/payload/:id/det, POST /api/register/self (stub).
	•	/api/validate returns { stepId, validity, reasons[] }; the UI uses this to drive Valid/Invalid pills.
	•	Validation schemas align with TokenConfigurationV0 and DistributionFunction variants.
	•	Business rule: max_supply ≥ base_supply when max_supply is set (reject on violation).  ￼
	•	Random distribution requires min ≤ max.  ￼
	•	StepDecreasingAmount defaults max_interval_count to 128 if omitted (and caps as specified).  ￼

Accessibility & Mobile
	•	Mobile-first ergonomics: sticky header, sticky bottom Back/Next bar, large tap targets (≥ 44×44), safe-area padding.
	•	Semantic landmarks; labels bound to inputs; visible focus states; prefers-reduced-motion respected.
	•	Color contrast meets WCAG AA in light/dark modes; pill changes announced via aria-live.

Quality Gates (CI)
	•	tsc --noEmit passes; Vitest suite covers validators, QR chunking, DET payload (≥ 95% coverage for validators/chunking).
	•	(Optional) ESLint passes or excluded by agreement.
	•	Lighthouse Accessibility ≥ 90 on key flows.

Security & Docs
	•	“Identity & Private Key” path clearly labeled not recommended; no real private key ops in demo.
	•	CORS dev config is safe and minimal.
	•	README documents setup, endpoints, and example DET payloads (incl. Block/Time/Epoch distributions and recipients).
	•	Any constraints or defaults surfaced in error messages use clear, user‑friendly copy.

