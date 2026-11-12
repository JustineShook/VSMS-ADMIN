# Contact-number rules candidate — not deployed

This directory is a separate review artifact. The root `firestore.rules`, original tests, application code, and root Firebase configuration were not edited while preparing this candidate.

## Baseline and scope

- Project: `veresc-16c53`, default Firestore database.
- Active ruleset re-read on 12 November 2026: `projects/veresc-16c53/rulesets/36632b40-1bdd-4218-807b-b3504d18ad52`.
- Release last updated: `2026-11-02T10:20:31.958120Z`.
- `deployed.rules` is the retrieved source snapshot, with line endings normalized.
- `firestore.rules` is that snapshot plus the approved contact-number changes only.
- `deployment.diff` contains the complete deployed-to-candidate diff: one hunk, 32 additions and one deletion.
- `baseline.json` records the release and SHA-256 fingerprints.
- Candidate SHA-256: `79163c50d2d7513e4c13f7b40c6f9f9e1f1e8cb56c87c4e2cbe6278b4390c4e9`.

All content outside the approved contact section is byte-identical to the normalized deployed snapshot. Admin Staff grants, listings, subscriptions, bookings, and pending rejection-rule changes are not added. In particular, administrator authorization remains claim-only, matching the deployed rules; an `adminStaffAccess` document alone does not authorize admin operations.

## Local checks

| Check | Result |
| --- | --- |
| Emulator suite against the exact candidate SHA | 33 passed, 0 failed |
| Same non-contact regression suite against the deployed snapshot SHA | 29 passed, 0 failed |
| Contact/registration unit tests | 11 passed, 0 failed |
| Working root rules fingerprint | Unchanged |

The candidate suite is an isolated copy of the existing rules tests, adapted to the deployed baseline. It asserts the deployed claim-only admin policy and deployed scheduled-booking behavior. It excludes the two pending rejection reproductions; their proposed rule changes are not part of this candidate. Tests assert owner-only contact access, invalid-number rejection, unverified-only writes, role/protected-field preservation, all existing mobile registration roles, and unchanged existing feature rules. Successful and denied regression operations did not fail from expression limits.

Rules tests fail immediately if the file fingerprint does not match `baseline.json`. Every emulator run uses only `demo-veresc-admin`.

Run from the repository root:

```powershell
firebase.cmd emulators:exec --only firestore --project demo-veresc-admin --config review/contact-number/firebase.json "node --test review/contact-number/rules.test.mjs"
firebase.cmd emulators:exec --only firestore --project demo-veresc-admin --config review/contact-number/firebase.json "node review/contact-number/run-baseline-tests.mjs"
node --experimental-strip-types --test tests/contactProfile.test.ts tests/validation.test.ts
```

No deployment, real SMS, or live account/data updates were performed. Browser and live deployed behavior remain unverified. Re-read the active release before any separately approved deployment, since production could change after this review. Do not deploy the root rules file as a substitute for this candidate.
