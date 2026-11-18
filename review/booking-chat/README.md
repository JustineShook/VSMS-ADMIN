# Booking chat rules candidate — review only

Not deployed. No live messages or account data were written during preparation or testing.

## Baseline and scope

- Project: `veresc-16c53`, default Firestore database.
- Baseline was fetched read-only from the active `cloud.firestore` release, not Git HEAD.
- Active baseline ruleset: `projects/veresc-16c53/rulesets/8066e1ce-4888-4c41-93bd-22e93d39ca2a`.
- Release updated: `2026-11-12T13:33:41.622144Z`.
- Baseline SHA-256: `79163c50d2d7513e4c13f7b40c6f9f9e1f1e8cb56c87c4e2cbe6278b4390c4e9`.
- Candidate SHA-256: `3ab5bad87e5865fbd8ed0d49483d1b32557a8e9689c2d959cb14910ba84f527b`.

`firestore.rules` is the retrieved `deployed.rules` plus the approved booking-message match block only. `deployment.diff` is the complete deployment diff: one hunk, 70 added lines, no deletions. Removing the new block restores the deployed source byte-for-byte. The contact-number rules and all other deployed policies are preserved.

No Admin Staff grants, listing changes, subscription changes, booking transition changes, or pending rejection-rule changes are included. The main working rules and the existing contact-number review directory were not edited.

`firebase.json` is dedicated to this candidate and names only Firestore rules for `(default)`; it does not configure Hosting, indexes, Storage, or Functions. A future deployment requires separate explicit approval and a fresh active-baseline/fingerprint check.

## Local results

| Check | Passed | Failed |
| --- | ---: | ---: |
| Chat rules and actual service integration against candidate | 13 | 0 |
| Contact and existing-feature regressions against candidate | 33 | 0 |
| Same regressions against retrieved deployed snapshot | 33 | 0 |
| Mocked chat service and UI | 11 | 0 |

Rules suites verify the artifact SHA-256 before loading it. Chat tests cover all four provider types, active/closed/pending statuses, outsiders and unauthenticated access, impersonation, suspended senders, immutable messages, invalid payloads, bidirectional real-time delivery, stable-ID retries, and 115-message pagination with tied timestamps. Contact/regression tests retain the deployed claim-only admin policy and deployed feature behavior. No expression/access-limit failures were found.

The test files are isolated copies adapted to this review directory. Chat service integration imports the current mobile service and types from the sibling `VeResc` workspace. Tests use only local emulator projects `demo-veresc-chat` and `demo-veresc-admin`.

Run from `VeResc-Admin` with Java 21 and Firebase CLI available:

```powershell
$env:VERESC_TEST_NODE_MODULES = (Resolve-Path node_modules).Path
firebase.cmd emulators:exec --only firestore --project demo-veresc-chat --config review/booking-chat/firebase.json "node --test review/booking-chat/chat.rules.test.mjs review/booking-chat/regression.rules.test.mjs"
```

For the baseline regression comparison, run `regression.rules.test.mjs` in a separate emulator invocation with `CONTACT_RULES_BASELINE=1`. Do not run baseline and candidate regressions concurrently: they share the same demo fixture project. No deployment command is required for these checks.

## Two-account device checklist — not executed

Use an isolated test backend with Account A as the customer and Account B as the assigned provider. Repeat with a provider test account of each type. Do not run message steps against production without separate approval for deployment and live testing.

1. Pending: confirm Chat is unavailable for both accounts. After acceptance, open the same booking's Chat on both devices.
2. Messaging: send in both directions; check bubbles, timestamps, ordering, multiline text, and reopening history. Reject blank text and enforce the 1,000-character limit.
3. Retry: disconnect one device, attempt a send, reconnect, and retry. Confirm exactly one message appears on both devices. Rapidly tap Send and Retry; check for duplicates.
4. Keyboard: check Android/iOS keyboard opening, multiline typing, composer visibility, scrolling, and Back without sending a draft.
5. Lifecycle: type a draft, leave the chat or switch bookings/accounts, and reopen. Confirm the draft is cleared and no message was sent automatically. Verify older-message pagination in a seeded long conversation.
6. Closure: close a booking while both chats are open; confirm sending disappears and history remains readable. Check completed/cancelled/declined records and preserved SMS, call, booking, and notification controls.

Physical-device layout, keyboard behavior, real mobile-network interruptions, and background/foreground behavior remain unverified.
