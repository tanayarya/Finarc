# Finarc product story continuation

Completed October 4, 2026.

[Open the new sections in Figma](https://www.figma.com/design/WXrskunGL8uEohZgQgvGYA/Finarc-Product-Case-Study?node-id=16-25)

All 27 sections are complete. No sections remain pending. See final-pass.md for the full editorial review, investor narrative and UI insertion guide. Master 11:25 is preserved at 1440 × 67920 pixels. Earlier entries below record previous passes.

## Earlier portfolio and commitments pass

| Section | Title | Node | Height |
| --- | --- | --- | --- |
| 10 | Rent. SIP. Repeat. Your month, remembered. | 16:25 | 2360 |
| 11 | Your wealth is bigger than your watchlist. | 16:49 | 2770 |
| 12 | A card swipe ends. The obligation stays. | 16:65 | 2480 |
| 13 | Ask the question. Skip the search. | 16:83 | 2270 |
| 14 | Even the quiet balance has a story. | 16:98 | 2420 |

Instrument Sans Medium headings and Inter body text reuse the existing Product page styles. Large headlines keep the approved line height and tracking. Colors reuse the existing monochrome variables. Every product screen space is an editable instance. The compositions include an illustrative monthly rhythm, an investment bento, card obligations, example AI questions, and an interest calculation story.

The preceding budget copy now describes weekly, monthly, and yearly planning instead of repeating the Telegram pitch. The ledger copy now distinguishes the roles of income, expenses, and transfers. Their layouts were preserved.

## Screen insertion spaces

| Screen | Instance | Dimensions |
| --- | --- | --- |
| Recurring rules and upcoming payments | 50:75 | 792 × 772 |
| Portfolio overview and holdings | 50:116 | 1232 × 696 |
| Credit card and statement detail | 51:61 | 744 × 602 |
| Dues and settlements | 51:65 | 416 × 602 |
| AI conversation | 51:87 | 802 × 814 |
| Account activity and savings interest review | 51:117 | 722 × 752 |

## Completed closing sections

25. **Build the habit. Earn the next chapter.** Roadmap, proposed acquisition and revenue paths, and pilot evidence. Figma node 17:130.

26. **Make room for your next move.** A closing invitation that brings the complete money story back to everyday life. Figma node 17:152.

27. **The story is clear. So is the evidence.** Product evidence, 26 UI spaces and the distinction between examples and validated outcomes. Figma node 17:164.

## Product evidence

Copy checked against the local product implementation:

* src/lib/services/recurring.ts: scheduled transaction materialization, linked investments, pause and skip behavior.
* src/lib/services/commitment-forecast.ts: 90 day known commitments with a 30 day summary. It excludes unscheduled spending, future card purchases, and investment sale proceeds.
* src/lib/services/notifications.ts: optional recurring, credit, dues, and low balance alerts.
* src/lib/services/investments.ts: supported holdings, trades, price refresh, and portfolio snapshots.
* src/lib/finance/credit-cards.ts: statement dues adjusted for subsequent payments and credits.
* src/app/api/ai/chat/route.ts: summaries or recent transaction context and configured cloud or local AI. No claim of complete historical access or guaranteed answers.
* src/lib/services/savings-interest.ts: daily recorded balances, configured annual rate, monthly or quarterly review, approval before income entry.
* src/lib/services/bond-interest.ts: bond interest review.
* src/lib/services/ipo-alerts.ts: current and upcoming NSE issues and optional alerts.
* src/app/(app)/reports/page.tsx: Sankey, comparison, category and account views, net worth, and asset distribution.

The dates in section 10 are an illustrative schedule. No fabricated adoption, research, performance, or competitor claims were added. Recurring records do not execute bank payments. Interest calculations require verification against bank records.

## Verification

All five new sections use only Instrument Sans and Inter. Readback found no text overflow, text overlap, or hyphens in the visible copy. Native composition screenshots were reviewed. The five sections contain 161 editable descendants, including 98 text nodes and six UI placeholder instances. No product UI images or flattened layouts were created.
