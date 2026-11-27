# Ownership, setup, trust and connected value

[Open section 21 in Figma](https://www.figma.com/design/WXrskunGL8uEohZgQgvGYA/Finarc-Product-Case-Study?node-id=14-11)

24 of 27 sections now use the approved direction. Three remain. The existing master 11:25 is preserved at 1440 × 63510 pixels.

## Completed sections

| Section | Canvas title | Visible hook | Node | Height |
| --- | --- | --- | --- | --- |
| 21 | Your financial life. Under your control. | Your financial life. Under your control. | 14:11 | 2870 |
| 22 | Start with one account. Build the whole picture. | A complete picture starts with one known balance. | 17:67 | 3220 |
| 23 | Trust grows when the numbers can be checked. | Trust begins where a number can be explained. | 17:85 | 3210 |
| 24 | One record makes the next question easier. | One record. More answers. | 17:109 | 3190 |

Section 21 uses a large editable key illustration and three ownership choices: self hosting, portable records, and AI context. CSV is described as a transaction export; JSON is described as a full backup. The restore note explains replacement of current data and the vault encryption secret requirement.

Section 22 uses three stepped white cards on black. The story begins with an account and opening balance, moves to a dated transaction, then adds holdings, recurring bills and reminders. It makes no automatic bank connection or instant setup claim.

Section 23 replaces proposed success percentages with concrete product behavior. An illustrative ₹5,000 transfer changes savings from ₹15,000 to ₹10,000 and cash from ₹2,000 to ₹7,000 while preserving the combined ₹17,000. A bento explains card repayment and scheduled records. The final area follows savings interest through calculation, comparison and approval.

Section 24 uses an orbital composition around an illustrative recorded ₹8,000 mutual fund purchase. It connects the event to cash, holdings, cash flow and AI context. The closing sentence is “Bring the record forward. Make the next decision with more context.” No retention or customer outcome is claimed.

## UI insertion spaces

| Screen | Instance | Dimensions |
| --- | --- | --- |
| Settings: backup, export and AI sharing | 71:76 | 1232 × 702 |
| Create account: opening balance | 71:108 | 408 × 618 |
| Account overview and next record | 71:111 | 800 × 618 |
| Savings interest review and approval | 72:101 | 712 × 710 |
| Overview: accounts, commitments, holdings and recent activity | 72:141 | 1232 × 700 |

## Product sources

Copy checked against README.md; src/app/(app)/settings/page.tsx; src/app/api/backup/export-csv/route.ts; src/app/api/ai/chat/route.ts; src/app/api/accounts/route.ts; src/lib/validators.ts; src/lib/finance/balances.ts; src/lib/finance/analytics.ts; src/lib/services/recurring.ts; src/lib/services/savings-interest.ts; src/lib/services/investments.ts; and src/app/api/reports/cashflow/route.ts.

AI sharing can send configured context to a cloud provider. The design does not claim all data stays on the device. Self hosting is supported; an open source licensing claim was not added. Scheduled records do not execute bank payments. Interest is an estimate for review against bank records. These are product descriptions and labeled illustrations, not fabricated research results.

## Verification

The four sections contain 157 editable descendant nodes: 91 text nodes, 41 frames, 10 component instances, eight ellipses, five rectangles and two vectors. The ten instances include section labels and five UI spaces. No raster layout was added.

Instrument Sans and Inter reuse the existing Product page styles. Readback found no text overlap, out of bounds text or hyphens in the visible copy. All four sections were visually reviewed together. The final overview space was enlarged and its stronger closing sentence was checked in a second screenshot. Temporary review clones were removed. The master retains 27 sections.

## Remaining titles

25. **A clearer today. A more capable tomorrow.** A proposed roadmap that distinguishes planned priorities from current capabilities. Node 17:130.

26. **Make room for your next move.** The closing invitation, bringing the complete money story back to everyday life. Node 17:152.

27. **Sources, screen spaces, and proof.** Product evidence, the UI insertion guide and the status of illustrative examples. Node 17:164.
