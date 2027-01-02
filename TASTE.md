# Finarc: design taste

What the owner of this app likes, dislikes and expects, learned from months of building it together. Read this before you design or change anything on screen. It is written for designers and for AI agents, and it records real verdicts, not general advice.

If a rule here and a "best practice" disagree, this file wins.

---

## 1. The taste in one paragraph

Calm, black and white, very clean, with big confident numbers and one piece of life on each screen. Everything is quiet so that the money stands out. Colour is information, never decoration. Shapes are round and flat. Nothing is squeezed, nothing is generic, nothing looks like a template. When something moves, it moves for a reason and it feels soft. When something is empty, it still looks designed. The owner wants people to say "this feels better than the apps I pay for", and will reject work that is merely fine.

## 2. The seven rules that matter most

1. **Clean is the minimum, not the goal.** "It looks clean, but it's too generic" is a rejection. Every important screen needs one idea of its own that comes from the user's real data.
2. **Be sensible first, creative second.** A chart must answer a real question a person has about their money. If it doesn't, no amount of beauty saves it.
3. **Use the space.** A wide area with one small chip in it looks unfinished. A small message in a large, important place is a waste. Match the size of a thing to its importance.
4. **Everything lines up.** Logos, icons, text and edges sit on shared lines. The owner sees a few pixels of misalignment immediately.
5. **No hanging text.** Labels in a row or grid are the same length class and the same number of lines. One lonely word on a second line is a bug.
6. **Never break what works.** Visual work changes the look only. Logic, data, shortcuts and accessibility stay exactly as they were.
7. **Don't touch what is already loved.** Improve what was asked, leave the rest alone.

## 3. How the owner gives feedback, and what it means

Messages are often dictated, fast, and full of speech-to-text mistakes. The taste behind them is precise. Translate, don't take them literally.

| They say | They mean |
|---|---|
| "blood", "Gaussian blood", "bloody" | blur, Gaussian blur, blurry |
| "It's very poor", "very unpolished" | The idea may be right, but proportion, spacing or finish is off. Redo the design, don't tweak it. |
| "It's too basic", "too generic" | It looks like a template. It needs an idea, not more decoration. |
| "Hanging text" | Text that wraps and leaves a word alone, or labels of uneven length side by side. |
| "Learn from my taste" | Look at what they approved before. Reuse that language. |
| "Do not copy, but look into something similar" | Take the principle from the reference. Never the shapes, the code or the name. |
| "Don't mimic, use that scenario somewhere different" | Keep the feeling, find a new use that belongs to this product. |
| "Fine" | Approved. Stop changing it. |
| "It's up to you" | They trust your judgement on this detail. Decide, and say what you decided. |
| "That's it" | The scope ends here. Don't add extras. |

They judge from screenshots and from using the app, not from descriptions. They change direction while work is in progress, and the newest message always wins. They like being told plainly what changed, what wasn't tested, and what they need to do.

## 4. Verdicts so far

The most useful section in this file. These are things that were really built and judged.

### Approved, treat as reference quality

| What | Why it worked |
|---|---|
| **Balance ahead**, cash drawn as a water level | A metaphor that explains itself. You see the level fall before you read a number. |
| **Target mix**, one fader per asset class | You touch it and it answers. It feels like an instrument. |
| **Money coming back**, deposits as arcs landing on their dates | Shows time and amount in a single gesture. |
| **The index comparison**, a bubble per holding above or below a line | One glance tells you who is ahead. |
| **Account and credit cards** | Real objects, rich but tidy. "Cards are perfect, don't touch." |
| **Growing habits, final version**: one line over the year against your usual range, with a ranked list beside it | Took several rejected attempts. It won because it compares you with yourself, shows one thing clearly, and offers the rest in a short list that scrolls. |
| **Sidebar wallet**: three stacked cards behind a notched pocket | Useful at a glance, feels physical, only appears when there is room. |
| **Full-width alerts drawn as small data pictures** | The drawing style was liked. The size was not (see below). |
| **"Running your numbers"**, a chart made of moving digits | Waiting became part of the product. It could only belong to a finance app. |
| **The black mascot holding different objects** | Simple, soft, one colour, one prop. Character without cartoon. |
| **Close and reload buttons as quiet circles** | Small, clear, out of the way. |

### Rejected, and the lesson in each

| What | What was wrong | Lesson |
|---|---|---|
| Three coloured pills with a warning icon | Loud, generic, wasted a wide row | Never use a caution triangle or tinted pills for everyday status. Draw the fact instead. |
| Alerts as a full-width band | Looked fine but took the best place on the dashboard | Even good-looking things must earn their space. It became a small deck beside the greeting, with a way to dismiss each one. |
| The alert deck beside the greeting, on phones, with a "Show hidden" link | "I don't want that" | The top of a phone screen stays clean. Alerts are whole sentences under the net worth card, and a dismissed one is simply gone. |
| Several "Growing habits" charts: grids, many small lines, bars | Hard to read, or busy without an answer | If it needs explaining, start again. |
| A first mascot set: four flat characters with pupils, smiles and small details | "Very poor." Childish, clip-art feeling | Fewer features. No pupils, no mouth, no outlines. Volume and light do the work. |
| The black mascot, first version | "Slightly looks like a frog" | Wide-set eyes, a squat body and splayed feet read as an animal. Taller, eyes closer together, feet tucked in. |
| Coloured mascots and a character picker | Not needed | One strong character beats a choice of four. |
| Strong blur behind the chat window | "Too much, I need very subtle" | Blur is seasoning. See section 9. |
| Animated digits inside the text input | An input must stay calm | Put the show where the user waits, never where they type. |
| A blue glow blob and a blue focus outline on the login page | Decoration without meaning | No gradient blobs, ever. |
| The logo at full size on login | Too big | It became 30% smaller. The logo is a signature, not a headline. |
| A pixelated app icon used inside the interface | Poor quality is spotted instantly | Always use vector files for the logo. |
| Two menu icons that looked alike | Recurring and Transactions were confused | Every icon in a list needs its own silhouette. |
| A page title repeated in the top bar | Said the same thing twice | Say it once. |
| A big "Collapse" button | Too large for a minor action | Size follows importance. |
| Four suggestion cards where two wrapped and two didn't | Uneven, untidy | Rewrite the words until all four match. |
| A clean welcome screen with a centred mascot, a slogan and four cards | "Clean, but too generic" | It now opens with a real sentence about today and a hill built from real spending. |

## 5. Colour

- **Neutral greys only, and one accent.** The interface is black, white and grey with no tint. The single brand colour is a clear blue.
- **Colour carries data or state.** Categories, positive, negative, near-limit. If you can't say what a colour means, remove it.
- **The shell is the opposite of the page.** On desktop the sidebar and top bar are black in light mode and light in dark mode, with the page as a rounded panel resting on it. This contrast is a signature. Keep it.
- **Light and dark are both first class.** Design in both. Never ship one that was only checked in the other.
- **Black objects need a lighter version in dark mode**, or they vanish. The mascot and the logo both have one.
- **Red is for real problems.** Over budget, overdue, a failed action. Never for "spending" in general.

### Tokens (from `src/app/globals.css`; always use these names, never raw values)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--shell` | `240 5% 3.5%` | `0 0% 100%` | Sidebar, top bar, phone tab bar |
| `--background` | `0 0% 97.5%` | `240 4% 6.5%` | The page panel |
| `--card` | `0 0% 100%` | `240 4% 10%` | Every widget, popover and input |
| `--muted` | `0 0% 95.5%` | `240 4% 14.5%` | The one raised grey: tracks, hovers, tiles inside cards |
| `--foreground` | `0 0% 9%` | `0 0% 97%` | Text, and solid black or white buttons |
| `--muted-foreground` | `0 0% 42%` | `240 4% 64%` | Secondary text |
| `--border` | `0 0% 90.5%` | `240 4% 16%` | Hairlines only |
| `--brand` | `229 91% 61%` | `229 95% 68%` | The accent |
| `--positive-fill` | `152 62% 46%` | `150 60% 50%` | Good |
| `--caution-fill` | `36 96% 55%` | `38 95% 58%` | Near a limit |
| `--negative-fill` | `4 86% 63%` | `2 88% 64%` | Over, overdue |
| `--viz-1` to `--viz-8` | brand, violet, pink, amber, teal, sky, coral, lime | same order, lighter | Categories, in this fixed order |

Text on a card uses `--positive`, `--caution` and `--negative`, which are darker and readable. The `-fill` versions are for shapes.

## 6. Shape, surface and space

- **Cards are flat.** No border, no shadow. They separate from the page by fill alone. Only things that truly float (dialogs, menus, the chat window) get a shadow.
- **Large, soft corners.** Cards `1.5rem`, the page panel `1.75rem`, the chat window `2rem`, buttons and pills fully round. An inner corner is always smaller than the outer one around it.
- **Generous but not empty.** Big margins around, tight grouping inside. Large blank areas inside a card mean the card is the wrong size or lacks an idea.
- **Hairlines, not boxes.** Separate rows with a thin line or with space. Avoid boxes inside boxes.
- **Physical metaphors are welcome when they help**: a wallet with a pocket, a deck of cards, a calendar page, a water level. Keep them flat and precise, never glossy.

## 7. Type and numbers

- **One typeface: Inter.** Hierarchy comes from size, weight and grey, not from new fonts.
- **The number is the hero.** Large, semibold, slightly tight tracking (about -0.03em). Its label is small and grey.
- **Headlines are medium-large, semibold and tight**, about 26 to 32px, never bold and wide.
- **Digits are tabular** wherever they line up or change (`.tabular`).
- **Short amounts in summaries** (₹2.6L, $83K), full amounts where the exact figure matters.
- **Amounts can always be hidden.** Every amount goes through `Masked` or `Amount`. A new screen that ignores this is broken.
- **Balance headings** so the last line never holds one word (`text-balance`).

## 8. Words

- Plain, short, spoken. "Add an account and I'll keep an eye on it." Not "No accounts found."
- **Never show "Uncategorised".** Every expense lands in a real category by default.
- Lead with the answer: "Insurance is nearly used up: ₹6.6K left."
- One idea per line. No jargon, no exclamation marks, no filler such as "based on your data".
- Labels that sit together are written together: *My spending, My budgets, My next bill, My month*.
- Buttons say what happens: "Turn on PIN", "Show me", "Add an account".
- Empty states speak like a person and offer the next step.
- Local touches (rupees, lakhs, Indian tax, the Nifty index) appear only when the app's currency calls for them.

## 9. Blur, depth and glass

- Behind a window: about **1 to 1.5px** of blur with a light dim. You should still be able to make out the page. Its only job is to say "this is paused".
- Under a sticky header: a **progressive** blur that starts at nothing and grows gently towards the edge, 5px at the very most, with a fade of the surface colour over it. Content should melt as it passes under, never look smeared.
- No frosted cards, no glass panels, no glow.

## 10. Charts

The owner cares about these more than anything else on screen.

- **Not another bar, line or donut.** Those are allowed when they are truly the clearest answer, but the wish is always "sensible and creative".
- **Start from the question**, such as "Will I run short, and when?". Then find the picture that answers it without a legend.
- **Compare the user with themselves.** Usual against now is more useful than any absolute total.
- **One message per chart.** Highlight one thing, quieten the rest to grey.
- **The top few, then a scroll.** About five items on show, the rest reachable, in a tight row.
- **Label directly.** Avoid legends that make the eye travel. If a label can collide with the data, move it to a caption line below.
- **Interactive by default.** Hover or drag shows the exact value in a small dark pill. It must work with a finger too.
- **Honest scales.** No tricks to make a change look bigger. Estimates are marked as estimates.
- **Small glyphs count as charts.** Seven tiny bars for the week ahead, a ring that starts a second lap once over budget, a calendar page with the due date. Prefer these to generic icons.
- Skip a chart if the data would leave it mostly empty.

## 11. Motion

- **Soft springs, short times.** Most things settle in 0.3 to 0.5 seconds. Presets live in `src/components/kit/motion.ts`.
- **Things come from somewhere.** The chat window unfolds from the mascot's corner and folds back into it. Nothing simply appears.
- **Leaving is designed as carefully as arriving.** The owner asks for "very good animation on exit" as its own item.
- **Stagger gently**: headline, then content, then input, about 45ms apart.
- **Useful friction is allowed.** A short, beautiful wait before an answer makes it feel considered. Keep it to about 1.5 seconds and never use it for navigation.
- **Navigation is instant.** The menu highlight moves the moment it is clicked, even if the page needs longer.
- **Numbers roll, then rest.** After that, everything is still. No endless loops except the mascot's breathing.
- **Reduced motion is respected everywhere** with a plain fade.
- One object must never exist twice on screen during an animation.

## 12. The mascot

- **Matte black, soft, three-dimensional.** One continuous body whose crown sweeps over in a single curve, an echo of the arcs in the logo.
- **Two tall, blank white eyes, close together.** No pupils, no mouth, no brows. Feeling comes from posture, eye direction and blinking.
- **Hands and feet are separate rounded shapes** that don't touch the body.
- **One coloured object at a time**, chosen by the subject: bag for spending, target for budgets, calendar for bills, bank card for cards, bars for investments, coin for net worth, piggy bank for the month, wallet for accounts. The object is the only colour.
- **Empty-handed by default.** On the welcome screen and in the corner it holds nothing; its movement is enough. It picks something up only while a card is hovered, and in the chat header where the object shows the subject.
- **It behaves.** It looks at the pointer, looks down while you type, bobs while working, throws its hands up when the answer lands.
- **It is part of the data, not a sticker.** On the welcome screen it stands on the hill of this month's spending.
- Never add clothes, faces, extra characters or outlines. Never let it cover a number.
- It must not resemble any other brand's character. When it changes, move it further from the references, not closer.

## 13. The assistant

- Full screen on phones, a floating window on desktop. Never a small pop-up.
- It speaks first, with the one thing worth knowing today.
- Answers are never a block of text: one large sentence, then cards drawn from the app's own numbers, then a few follow-up questions.
- The same list never appears twice, once as text and once as a card.
- The input is one calm rounded field with a round send button. Nothing else in it.
- The header stays put: mascot in the middle, reload on the left, close on the right.

## 14. Layout

**Desktop**
- Sidebar, slim top bar, one rounded page panel. Search sits at the left edge of the panel, actions on the right.
- The collapsed sidebar shows only the arcs from the logo, exactly as drawn.
- The top of the dashboard is the most valuable place in the app. Only the greeting, a small alert deck and the period switch live there. On phones, only the greeting and the period switch.

**Phone**
- Designed for the phone, not shrunk to it. Bottom tab bar with a round add button, large touch targets, sheets from the bottom, content clear of the home indicator.
- No sideways scrolling of the page, ever.
- Nothing opens because a finger landed on it. Menus and rows wait for a tap, so a scroll can start anywhere.
- Haptics are subtle and Android only.

**Login**
- Small logo on top, one short title, six boxes. The box to fill is always lit. The field can't lose focus. Nothing else on the page.

## 15. Brand

- The logo files were drawn by the owner. **Use them exactly as they are.** Never redraw, thicken, recolour or "fix" them.
- `public/logo-black.svg` and `logo-white.svg` are the full logo. `mark-black.svg` and `mark-white.svg` are the arcs alone.
- Align the logo by its visible edge, not by its file box. The F sits on the same vertical line as the menu icons.
- Phone and home-screen icons are approved. Leave them. The iPhone one is the owner's own picture.

## 16. References

The owner shares screenshots and videos as inspiration. The rule is strict:

- Learn the **principle**: spacing, restraint, how something behaves.
- **Never copy** shapes, code, text or assets.
- **Never name** the source, in code, comments, files or commits.
- Say honestly when something you made is still close to a reference.

## 17. Before you show anything

- [ ] Does it answer a real question or do a real job?
- [ ] Is there one idea here that wouldn't appear in a template?
- [ ] Does its size match its importance?
- [ ] Do edges, icons and baselines line up?
- [ ] Any hanging word, cut-off label or uneven row? Check real, long names.
- [ ] Looked at in light **and** dark, on desktop **and** at 390px and 320px?
- [ ] Looked at with no data, one item, and a lot of data?
- [ ] Looked at with amounts hidden?
- [ ] Are opening, waiting and closing all designed?
- [ ] Does it work with a finger, a mouse and a keyboard?
- [ ] Did you leave everything that was already approved untouched?
- [ ] Did you look at the real screen, not only at the code?

If any answer is no, it isn't ready to show.
