# Coach & admin dashboard redesign, and the new meal plan builder

Date: 2026-12-19 · Status: draft for the owner's approval · Repo: amxl07/dawnagedash (`client/`, Supabase)

## 1. Why

- Coaches run their whole day from the web dashboard. Today it is a dark, generic admin template that does not match the new phone app, and it makes them hunt for who needs attention.
- **Building meal plans is the coaches' biggest pain.** Picking foods and getting quantities right is hard, and the numbers they see can't be trusted (section 2.3).
- The owner wants one product: the dashboard should look and feel like the redesigned phone app (Dawnage v2), feel calm and premium (the two reference images), and be much faster to use.
- The owner has given full freedom over what coaches and admins see.

**Success looks like:**
- A coach opens the dashboard and knows within 10 seconds who needs them today.
- A coach builds or adjusts a client's meal plan without typing a special text format, sees live totals against the client's targets, and never sees numbers jump on their own.
- Every meal plan a client sees in the phone app is built from verified foods and real quantities.

## 2. What exists today (from the code and a run of the current build)

I built the current dashboard and ran it with sample data (1 coach, 8 clients, the repo's food list) at 1440×900. The screenshots are in the review sheet sent with this document. The new screens are on the design canvas "Dawnage coach dashboard redesign".

### 2.1 Size and how it's built
- React + Vite + Tailwind + shadcn/ui (Radix), wouter routes, TanStack Query, recharts.
- 20 pages, 48 feature components and 28 base components, about 22,700 lines in `client/src`.
- **Dark mode is forced** (`<html class="dark">` in `client/index.html`). Inter and Poppins load from Google Fonts.
- **Colours mostly come from the theme:** 987 theme-colour classes against 208 hard-coded ones (83%). The hard-coded ones sit mostly in the admin pages and the client table's status badges. Changing the theme file and about 12 base components re-skins most screens.

### 2.2 How coaches work today
- Signing in lands on **My Clients**: one table with columns for Package, Feedback, Photos, Measurements, Last check-in, Attention and Notes. There's an "Attention" score with reasons (`client/src/lib/coach-utils.ts` → `calculateAttentionScore`), but it's one column among nine, and the page leads with a card that just says "Active Clients 8".
- Clicking a row opens a side sheet. "Open Full Dashboard" then **swaps the whole sidebar** to the client's menu (Dashboard, Check-ins, Measurements, Plans, Workout Logs, Weekly Feedback, Media, Profile). This happens through `viewedUserId` in session storage, so the URL never names the client. Back and refresh behave oddly, and links can't be shared.
- The coach sees each client through the **same pages clients used**, with titles like "Comprehensive insights into your fitness journey".
- Weekly check-ins have **no "reviewed" state**, so a coach can't clear their queue.
- Plans live under one "Plans" page with Training/Nutrition tabs and three sub-tabs. The meal plan editor sits below a "Select Your Nutrition Plan" card.

### 2.3 Meal plans: why coaches struggle
How it works today (`client/src/components/EditableMealPlan.tsx`, `pages/Plans.tsx`, `components/MealTemplateTable.tsx`, `hooks/useTemplates.ts`):
- A plan is 5 fixed meals. Each meal is **one line of free text** ("Whole Eggs (2 pcs), Wheat Bread (2 pcs)") plus total calories, protein, carbs and fat.
- In the client editor, a regex reads the text, guesses each food by partial name match, and guesses units:
  - A bare number of 10 or less is read as "servings".
  - "pcs" against a per-100 g food multiplies by 100 g.
  - Unknown text counts as 0 kcal.
- **Opening Edit re-runs this on every meal and overwrites the saved numbers.** In my run, pressing Edit on a 1,564 kcal plan, with nothing typed, made it **7,680 kcal**: "Almond (10 pcs)" matched "Almond Butter" and became 6,229 kcal for one snack. Typing "2 roti, paneer" into breakfast then took it to 8,236 kcal, because "2 roti" became "2 g Rumali roti". Every meal box showed its own suggestion list at once.
- The template editor doesn't use the food list at all. Coaches type the text and then **type the macros by hand**, so text and numbers drift apart.
- A plan is identified only by "calorie target + diet type" (1200–2800 in steps of 200; Vegetarian / Eggetarian / Non-Vegetarian). Changing the dropdown silently shows a different saved plan. Only one coach template per pair is ever found (`.limit(1)`).
- There are no protein/carb/fat targets, no client context (allergies, usual meals, weight), no "scale to target", and no household units (katori, roti, scoop).

**The food list itself is unreliable.** I checked the bulk file `sqlmigrationfiles/import_full_food_database.sql` (581 rows):
- 241 rows (41%) have calories that don't match their macros (4·P + 4·C + 9·F) within 25%.
- 52 rows have more than 100 g of macros per 100 g. For example "Besan" and "Amaranth" have the calorie number copied into protein, and Broccoli shows 265 kcal per 100 g.
- There are 11 duplicate names.
- The global templates use only 26 foods. Two of them ("Almond", "Cashew") don't exactly match food names ("Almonds", "Cashew Nuts"), which is exactly what produced the 6,229 kcal snack.
- *The live table may differ from the files. Confirm with a read-only export before cleaning.*

### 2.4 Bugs found along the way (fix in this work)
1. **Assigning a meal template from Templates drops the mid-morning snack** for clients. It writes meal type `'Mid-Morning Snack'` (`hooks/useTemplates.ts:752`), but the Plans page and the phone app read `'Mid Morning Snack'` (`mobile/src/hooks/usePlans.ts` `MEAL_ORDER`).
2. **Every meal plan save deletes first and then inserts** (editor save, Confirm, Copy, Assign). If the insert fails, the client is left with no plan.
3. Each of the 5 meal boxes loads the whole food list separately on every edit.
4. When a client has no rows of their own, the dashboard falls back to the coach's template, but the phone app only falls back to global templates. The coach and the client can see different plans.

### 2.5 What the phone app reads (must keep working)
- `meal_plans` rows for the client's pointer (`users.active_meal_plan` = `{"calories":1600,"dietType":"Eggetarian"}`), `day_of_week = 'Daily'` (else `'Monday'`). It reads 5 meal types in a fixed order, with `description`, `calories`, `protein`, `carbs` and `fats`.
- `description` is shown as **lines**: the first line is the meal's name, and the other lines are its items, which expand (`mealLines` in `mobile/src/features/nutrition/nutrition-model.ts`). Item-by-item plans can therefore show properly in the phone app with no app update.

## 3. Goals, non-goals, anti-goals

**Goals**
- The dashboard uses the Dawnage v2 look (grey canvas, raised white cards, sunken wells, dark capsule navigation, coral), light by default, with dark available.
- A real coach home ("Today") built around who needs attention, plus a client page with the client in the URL.
- A meal plan builder made of item rows: pick a food, set a quantity in a unit coaches think in, and see live totals against targets.
- A clean, verified food list with household units.
- Admin pages in the same system.
- Every step can be checked with screenshots, so smaller models can do the page-by-page work safely.

**Non-goals (this project)**
- Chat or messaging inside the app. Coaches use WhatsApp, so we only link to it.
- AI meal generation, recipes, shopping lists and micronutrients.
- Different meals per weekday, more than 5 meals, and "or" options within a meal. All three need a phone app change (section 13).
- Rewriting the training plan editor. It gets the new look and small fixes only.
- Any change to the client-facing phone or web app.

**Anti-goals (it fails even if it "works" if…)**
- Numbers change without the coach doing anything.
- A coach has to learn a text format.
- The reference images get copied literally: invented charts, steps, distance or a chatbot with no data behind them.
- The dashboard becomes slower or busier than today.

## 4. Approaches considered

**How to rework the UI**
1. **Re-theme, then restructure screen by screen in the existing app** *(picked)*. Theme variables and base components first, then a new shell, then each page. Data hooks, queries and permissions stay as they are. The cost is low, the risk is low, and each step can be screenshotted.
2. Rebuild the dashboard from scratch in a new app. This throws away working data logic and doubles the work.
3. Design every screen in Figma first. It costs Make credits, busy work screens drift from real data, and two copies have to be kept in sync. Instead, key screens are designed on a canvas from the real data (the review pack) and the rest follow the rules in this document.

**How to fix meal plans**
1. **Item rows backed by a verified food list with household units, saved as structured items, with text and totals generated for the phone app** *(picked)*.
2. Keep free text and improve the parser. However good the parser gets, it still guesses, and every guess is a silent wrong number.
3. Coach-typed macros only (no food list). That's fast, but it's the template editor's problem today: text and numbers drift.

## 5. The look (applies everywhere)

Tokens come from the phone app (`mobile/src/theme/colors.ts` `designPalettes`, `mobile/src/theme/tokens.ts`). They map onto the dashboard's existing CSS variables in `client/src/index.css`, so shadcn components inherit them.

| Role | Light | Dark | Notes |
|---|---|---|---|
| Canvas (page) | `#e8e8e8` | `#151515` | `--background` |
| Raised (cards, table, popovers) | `#ffffff` | `#232323` | `--card`, `--popover` |
| Sunken (inputs, search, segmented track, wells) | `#e0e0e0` | `#0b0b0b` | inset shadow |
| Line | `#d4d4d4` | `#333333` | hairlines only |
| Ink / muted text | `#0a0a0a` / `#5c5c5c` | `#f5f5f5` / `#a6a6a6` | |
| Brand coral | `#dc6444` | same | large text, icons, active marks |
| Brand fill (buttons with small white text) | `#b9472a` | same | primary buttons |
| Brand soft | `#f6ddd4` | `#3a2019` | chips, highlights |
| Capsule (sidebar) | `#4f4f4f`, active item white pill with ink text | `#2e2e2e` | |
| Success / danger | `#1b6b40` / `#b3261e` | `#4cc27f` / `#ff7a6e` | |
| Warning | `#946200` | `#e2b84b` | from the phone palette's chart3 |
| Input edge (empty field) | `#7a7a7a` | `#6b6b6b` | ≥3:1 |

- **Shadows:** raised `0 10px 28px rgba(0,0,0,.07), 0 1px 2px rgba(0,0,0,.04)`; inset `inset 0 2px 6px rgba(0,0,0,.07), inset 0 -1px 0 rgba(255,255,255,.55)`. Use the dark versions from `designShadow` in dark mode.
- **Radii:** card 24, tile 22, input 16, chip 14, button pill 999, table container 24, dialogs 28.
- **Type:** Sora (500/600) for page titles, section titles, numbers and buttons. Inter (400/500/600) for body, tables and forms. Drop Poppins.
  - Scale: display 40/44 (Today greeting only), page title 28/34, section 20/26, card title 16/22, body 14/20, table 14/20, caption 12/16, numbers in tiles Sora 28–34.
  - Tabular figures for every number in a column.
  - Nothing a coach must read is smaller than 12px.
- **Density:** this is a work tool. Table rows are 56px, card padding 20–24px, page gutter 32px (24px under 1280px).
- **Motion:** 120ms press, 200ms enter. Respect `prefers-reduced-motion`. No looping animation in the dashboard.
- **Appearance:** Light (default), Dark or Match device, set in the account menu and remembered on that browser. Remove the forced `dark` class.
- **Charts (recharts):** ink line for the main series, coral for the highlighted series or point, grey grid at 40% opacity, no legend when there's one series, values in tooltips with units.
- **Chips (one style everywhere):** soft background plus a coloured dot plus a word. Colour is never the only cue.
- **A client's health is one status chip, using today's attention score** (`calculateAttentionScore` level):
  - **Needs attention** (high): danger.
  - **Watch** (medium): warning.
  - **On track** (low): success.
- **Other facts get their own place, not the status chip:**
  - **Weekly review** has its own chip: **To review** (coral), **Reviewed** (neutral with a tick), **Overdue · N days** (danger).
  - **Silent 3+ days** shows as the last check-in in warning colour.
  - **Ending soon** shows as the package end date in warning colour.
  - **New** is an outlined label next to the name.

## 6. Navigation and shell

- **Left capsule sidebar**, like reference image 2. It's a dark rounded panel floating inside the canvas with a 16px margin.
  - Full width (240px) with labels from 1280px up.
  - Icon rail (84px) with labels under the icons from 1024px to 1279px, like reference image 1.
  - A drawer below 1024px.
  - The active item is a white pill with ink text and a coral icon.
- **Coach menu:** Today · Clients · Templates · Food list. "Claim clients" moves to a button on Clients that shows the number waiting.
- **Admin menu:** Overview · Coaches · Clients · Business · Payouts · Templates · Food list. When an admin views a coach, a coral strip at the top reads "Viewing as Riya Menon · Back to admin".
- **Top bar** (inside the canvas, not a black bar): page title area on the left; search (clients, ⌘K), the notification bell and the account menu (name, role, My profile for coaches, Appearance, Sign out) on the right.
- **Client pages move into the URL:** `/clients/:id/overview`, `/check-ins`, `/progress`, `/training`, `/nutrition`, `/feedback`, `/profile`.
  - A small route wrapper sets `viewedUserId` from `:id`, so the existing pages keep working unchanged underneath.
  - The old routes (`/plans`, `/check-ins` and so on, when a coach is viewing a client) redirect to the new ones.
  - The sidebar never swaps.

**My profile (28 December 2026):** a coach fills in what their clients will see of them: a photo, a title, a few facts, specialties, how they coach, certificates, achievements, languages, availability and a WhatsApp number. Every field may stay empty, and clients never read that something isn't there. The page is `/coach/profile`, from the account menu; an admin opens the same page for any coach from Coaches (`/admin/coaches/:id/profile`). Beside the form stands a phone with what clients see, drawn from the same rules as their app (`shared/coach-profile.ts`) and from what is typed, not from what is saved; below 1280 px it opens from a button. Everything but the certificates is stored with one Save, which never overwrites what somebody else saved meanwhile. Certificates are saved one by one, and only an admin can mark one as checked, for the version they looked at; any change takes the seal away. Clients can't see any of it before part 2. Its own design: `docs/superpowers/specs/2026-12-28-coach-profile-design.md`.

## 7. Coach: Today (new home)

What a coach sees first:
- **Greeting:** "Good morning, Riya", the date, and one line: "3 clients need you today · 2 check-ins to review".
- **Four count tiles that act as filters:**
  - Needs attention (the high level only; "Watch" clients still appear in the queue).
  - Weekly check-ins to review.
  - Silent 3+ days.
  - Packages ending in 14 days.
  - Each tile opens Clients with that view selected.
- **The "Needs you" queue** (main column): one card for each client who is Needs attention or Watch, has a weekly check-in to review, or has a package ending within 14 days, ordered by attention score.
  - Each card shows avatar, name, package and the reason chips from `calculateAttentionScore` (for example "Joint pain reported", "No check-in in 6 days").
  - Each card has one primary action that fits the reason: **Review check-in**, **Open client** or **Renew package**, plus "Mark reviewed" where it applies.
  - Reviewing removes the card.
  - Empty state: "Everyone's on track. Nice work." with a link to Clients.
- **This week** (side column): check-ins today, average nutrition score across the roster, workouts logged against target, and roster consistency. All are computed from data the roster page already loads.
- **Recent activity:** the coach's notifications (weekly check-ins arrived, packages ending), newest first, each linking to the client. A logged run links to that run, and logged meals to their day (section 9).

**Who is on Today (26 December 2026):** the queue, the tiles and "This week" are about **current clients**. A client is current when at least one of these is true:
- their package runs, starts within 14 days, or ended 14 days ago or less;
- their package starts later than that, and they checked in, daily or weekly, during the last 60 days: they were renewed early, and must not be missed if they go quiet;
- they sent a daily or weekly check-in, or logged a workout, a run or a meal, in the last 14 days, whatever their package says;
- this coach took them on in the last 14 days.

Everyone else is **Finished** (their last package is over) or **Not started** (they have no package dates, or a start more than 14 days ahead and no check-in in the last 60 days). They stay on the coach's list and in search, get no status, no score and no reasons, and nothing is expected of them. Under the queue a quiet card says how many there are, with a link to each list: "2 clients haven't started yet", "1 client has finished", and "They come back here when they check in, log a workout or renew." When nobody is current, the queue says "No active clients right now." instead of praising. The rule is `stageOf` in `client/src/lib/coach-roster.ts`, for Today, Clients and the client page alike.

The rules for "Needs attention" and "Silent" are today's (`coach-utils.ts`), so nothing changes in meaning. "To review" means a weekly check-in from the last 14 days with no review (section 12).

## 8. Coach: Clients

- **Saved views** as segmented chips with live counts: All · Needs attention · Watch · To review · Silent 3+ days · Ending soon · New (joined in the last 14 days) · Not started · Finished. The last two hold everyone who isn't a current client (section 7).
- **Beside the title:** "8 active of 11", or "8 active" when everyone is current.
- **Toolbar:** search by name or email, sort (Attention, with current clients first; Name, Last check-in, Package end), and the Claim clients button.
- **Table columns (raised white table, 64px rows):**
  1. **Client:** avatar, name, package and goal.
  2. **Status:** On track / Watch / Needs attention, with the top reason on hover; Not started / Finished, without one.
  3. **Last check-in:** relative ("2 days ago"), coloured when 3+ days.
  4. **This week:** check-ins as 7 small dots (Mon–Sun) and workouts "3/4".
  5. **Weight:** 30-day sparkline and change ("−1.2 kg").
  6. **Weekly review:** To review / Reviewed / Overdue · N days.
  7. **Package:** thin progress bar and "Ends 21 Feb", in warning colour within 14 days.
  8. **Note:** an icon when there's a private note, hover to read, click to edit (today's `coach_notes`).
  9. **Row menu:** Edit package, Unassign, Message on WhatsApp.
- **Clicking a row opens the client page** (the side sheet goes; its details move to the client header).
- **Under 1024px** the table becomes cards with the same facts.

## 9. Coach: the client page

**Header card** (always visible on every tab):
- Avatar, name, package chip, "Week 8 of 26", goal, and the status chip with reasons.
- Facts: age and height (assessment `q2`, `q3`), weight now with the 30-day change, diet type (from the meal plan; "Not set" when there's none), allergies (`q64`) and activity (`q69`).
- Actions:
  - **Message on WhatsApp**, which opens `https://wa.me/<phone>` and shows only when there's a number.
  - **Edit package.**
  - A pinned private note.

**Tabs:** Overview · Check-ins · Progress · Training · Nutrition · Weekly feedback · Profile.
- **Overview:**
  - Weight trend.
  - Adherence: check-ins per week, workouts per week, average nutrition score.
  - The latest weekly check-in with **Mark reviewed**. This marks that check-in and any older unreviewed ones for the client.
  - The latest daily check-in.
  - Current plans summary: workout plan name and days, and meal plan kcal and protein against targets, with "Edit".
  - The latest photo pair and a measurement change.
- **Check-ins:** today's table and charts, restyled. Copy is for the coach ("Asha's check-ins"), not the client.
- **Progress:** measurements and photos together (today's Measurements and Media pages).
- **Training:** workout plan (today's editor, restyled) and workout logs.
  - A second view, **Running** (`/training?view=running`): the running plan week by week, each logged run beside what was planned, and the coach's reply to it. The coach makes, changes and ends the plan there.
  - A dot on the tab says that a run from the last 14 days has no reply yet.
  - The switch "Strength | Running" on the tab leads there. The whole design is in `2026-12-27-running-plan-design.md`.
- **Nutrition:** the **meal plan builder** (section 10), supplements and nutrition notes as three sections on one page. No sub-tabs.
  - First on the page, **Meals logged**: what the client ate, a week at a time, Monday to Sunday. A day says how many meals were on plan, and its calories and protein against that day's plan, with small photos. Opened, it shows each meal beside what was planned when it was logged, so a newer plan doesn't change the past. The coach can like a meal and answer it once. An admin only reads.
  - "On plan" is eaten as planned, or within 10% of the meal's calories. "Different" is grey: a number is never praised or blamed. A number nobody gave is said to be missing and is never counted as 0.
  - Photos are deleted after 60 days. The meal stays and says so.
  - It is on every client's Nutrition tab. An address with `?day=2026-12-19`, as in the alert, opens that day in its week.
  - Of a client who has never logged a meal it says so, and below: "Clients log meals in the web app. The phone app has it from its next version on." An empty week of somebody who has logged before says only that, and a week that can't be read says that it can't.
  - The whole design is in `2026-12-28-meal-logger-design.md`.
- **Weekly feedback:** the list, with each answer readable and Mark reviewed.
- **Profile:** contact, program and the assessment summary.

Client-only screens (adding a check-in, onboarding, questionnaire wizard, phone workout carousel, logging) are not restyled. They are deleted once clients have moved to the web app.

## 10. The meal plan builder (the core of this project)

One component, used in two places: the client's Nutrition tab and Templates → Meals.

### 10.1 Layout
- **Top bar of the builder:**
  - Plan title (e.g. "Fat loss · 1,750 kcal").
  - Diet type (Vegetarian / Eggetarian / Non-vegetarian).
  - Status: "Published 12 Dec by Riya" or "Unpublished changes".
  - Actions: **Publish to client** (primary), **Save as template**, **Copy to clients**, and a menu with "Start over from a template" and "Clear plan".
- **Left (main):** five meal cards in order (Breakfast, Mid-morning snack, Lunch, Evening snack, Dinner).
  - Each card shows the meal title (editable, defaulting to its first two foods), the meal's kcal and P/C/F, its share of the day, the item rows and an "Add food" field.
- **Right (sticky panel):**
  - **Targets vs planned:** calories ring plus three bars (protein, carbs, fat). Each shows planned, target and difference. Within ±5% is success, within ±10% warning, beyond that danger.
  - **Scale to target** button.
  - **Client context:** goal, weight, diet type, allergies, "What they usually eat", "What makes eating as planned difficult", and digestion notes (from the assessment), plus the last 7 days' average nutrition score from check-ins.

### 10.2 An item row
- `[food name + small "verified" tick] [quantity stepper] [unit picker] [= grams] [kcal · P · C · F] [⋯]`
- **Quantity:** a number field with − and + buttons. Typing replaces the number, and ↑/↓ step it. Steps depend on the unit:
  - g/ml: 5 below 50, 10 up to 200, 25 above.
  - Countable units (piece, roti, slice, egg, scoop, katori, cup, glass, tbsp, tsp): 0.5.
- **Unit picker:** the food's own units by name (section 11), e.g. Rice (cooked): g · katori · cup. The weight of the chosen unit shows beside it ("= 150 g"). Changing the unit keeps the same amount of food and converts the number (100 g → 0.5 katori, rounded to the unit's step), so totals barely move.
- **"= grams"** shows the weight whenever the unit isn't grams, so coaches always see the real amount.
- **The ⋯ menu:** Replace food (keeps the calories as close as possible, see 10.5), Duplicate to another meal, Lock quantity (Scale won't change it), Remove.
- **Keyboard:** Tab moves through quantity → unit → next row. Enter in the last row focuses "Add food". Delete on an empty row removes it.

### 10.3 Adding a food
- One field per meal: "Add food — try '2 roti' or 'paneer 100 g'".
- Results appear in a single dropdown under that field only:
  - The list ranks verified foods first, then matches on the diet type, then exact and prefix matches, then aliases (roti = chapati = phulka; dahi = curd; atta = wheat flour; chawal = rice).
  - Each result shows its name, a short unit hint ("per katori 150 g · 174 kcal") and diet and verified marks.
  - Foods that don't fit the client's diet type are hidden, with a "Show all foods" link.
- **If the text includes a quantity** ("2 roti", "paneer 100g", "1.5 scoop whey"), the top result is pre-filled with that quantity and unit. **Nothing is added until the coach presses Enter or clicks.**
- **A number is only grams when the coach says grams.** "2 idli" is two idlis when the food has a weight for one. When it hasn't, the food starts with its usual amount, and the row says "You typed 2, but the weight of one isn't known. Check the grams." The same goes for a measure the food doesn't have ("1 cup rice"), two amounts ("1-2 eggs"), 0 and anything above 9,999. From 20 up ("rice 60"), a bare number is grams.
- After adding, the row appears with its quantity selected, so the coach can type over it at once.
- **Not found:** "Add '<text>' as a custom food" opens a small form: name, per-100 g or per-piece values, diet type and an optional unit. The food is saved to the coach's own list and marked "unverified" until an admin verifies it (section 11).
- **Recent and frequent:** with the field empty, show the coach's 8 most used foods for that meal type as one-click chips.

### 10.4 Numbers are calculated one way only
- Each food stores its base amount (`serving_size` + `serving_unit`, e.g. 100 g, or 1 piece) and the calories and macros for that base. Units store how many base amounts they hold (katori = 150 g; egg = 1 piece = 50 g).
- `amount_in_base = quantity × unit.base_amount`, and `nutrient = food.nutrient × amount_in_base / food.serving_size`.
- Sum the unrounded values, then round for display: kcal to the nearest 1, macros to 0.1 g.
- **Saved plans are never recalculated on open.** A plan shows exactly what was published. If a food's values change later, the plan shows a quiet "Food values updated · Refresh numbers" link, and nothing changes until the coach clicks it.

### 10.5 Scale to target
- "Scale to target" shows a preview: "1,564 → 1,750 kcal (+12%). Protein 97 → 108 g".
- **Pass 1:** all unlocked items are multiplied by the same factor (target ÷ planned) and rounded to their unit step. Countable units round to half or whole pieces.
- **Pass 2:** whatever gap is left after rounding is shared across the unlocked gram and ml items (rice, milk, oil and so on) in proportion to their calories, rounded to 5 g or ml.
- The preview names any target that's still missed, for example "Protein stays 8 g short. Add a protein food or swap a carb." Scaling never adds or removes foods.
- The preview lists every changed quantity (old → new) before **Apply**.
- **Undo** is available for 10 seconds.
- Per meal, the meal's ⋯ menu offers "Scale this meal to … kcal".
- **Replace food:** pick a new food. Its quantity is set to give the same kcal and rounded to its step, and the protein difference shows before confirming.

### 10.6 Targets
- The coach sets **calories** (any value, steps of 50) and **protein in grams**. Carbs and fat are optional.
- A "Suggest" link fills protein as 1.8 g × body weight (rounded to 5 g) when the weight is known. It's only a suggestion, never automatic.
- The targets are stored in `users.active_meal_plan` alongside the existing keys: `{"calories":1750,"dietType":"Vegetarian","protein":120,"carbs":null,"fats":55}`. The phone app ignores the extra keys.
- Templates carry their own targets.

### 10.7 Guards (warnings, never blockers)
- **Diet mismatch:** an egg or meat item in a Vegetarian plan gets the chip "Not vegetarian", and so on.
- **Allergy:** an item whose name or aliases contain a word from the client's allergy answer gets the chip "Check allergy: peanuts".
- **Unverified or custom food:** a small "unverified" mark.
- **Empty meal:** "No foods yet". The meal is allowed and is published as empty.
- **An amount that's probably a mistake:** the row says "Check the amount" in place of its macros. *Too little* is under 10 g or ml, or under a quarter of a piece, with under 20 kcal. *Too much* is one food with more than 1,000 kcal (or half of a larger day), more than 1,500 g of it, or 100 g of something that's used by the gram. Salt, spices, oil, sugar, seeds, tea and coffee may be small.
- **Values that can't be right:** a food nobody has verified whose calories don't fit its protein, carbs and fat says "values look wrong" instead of "unverified".
- **To check:** a card beside the meals lists all of this, with diet and allergy marks, a day more than 20% from its target, and a target that is very low or very high for a whole day. A click goes to the row.
- **Before publishing**, the same list is asked about once: "Check before you publish", with **Go back** and **Publish anyway**. What the coach confirms isn't asked again for that client in that browser. Values that look wrong are only listed, because the coach can't always change them.
- **Client plans to check:** Templates → Meal Plan lists clients whose published plan has such an amount or target, so that a mistake made earlier is found. It shows only when there is one.

### 10.8 Starting a plan
When a client has no meal plan, Nutrition shows three choices:
- **From a template.** The list is filtered by diet type and sorted by how close its calories are to the client's target, and shows each template's totals. After picking, the coach can **Scale to target**.
- **Copy from another client.**
- **Start blank.**

### 10.9 Publishing and safety
- Edits are kept automatically in that browser while the coach works ("Unpublished changes · kept on this device"), so a closed tab loses nothing.
- **Publish to client** saves the whole plan in one database transaction: rows replaced, pointer and targets updated (section 12). Either everything saves or nothing does.
- On success: "Published. Asha will see it in the app." The existing database trigger sends the client's "Your coach updated your plan" notification once a day.
- Leaving with unpublished changes asks "Publish now, keep for later, or discard?".
- **What the phone app gets** for each meal:
  - `description` = the meal title on line 1, then one line per item, e.g. "Roti (wheat) — 2 pieces (80 g)", "Low fat paneer — 100 g", "Whole egg — 2".
  - `calories`, `protein`, `carbs` and `fats` = the computed totals.
  - `items` = the structured list (new column).

### 10.10 Plans made before this change
- A plan with no `items` shows each meal's saved text and numbers as "Written meal".
- **Convert to items** suggests a match for each part of the text, using the "Name (qty unit)" format the templates use. The coach confirms or fixes each part, sees old against new totals, and publishes.
- Nothing converts by itself.
- The 54 global templates are converted once by a script into a review file that the owner or a coach approves before it's applied.

### 10.11 Templates → Meals
- The library is a list with filters (diet type, calorie range, Mine / Global) and a search. Each card shows totals and P/C/F.
- Template content keeps today's per-meal `name` and macros for older readers, and adds `version: 2`, an `items` list per meal and the template's `targets`.
- Opening a template opens the same builder. "Assign to clients" uses the same one-transaction publish per client, and shows a confirmation listing the clients whose current plan will be replaced.
- More than one template per calorie and diet pair is allowed. The old "one per pair" lookup is no longer used to decide what a client sees.

## 11. Food list

- **Clean-up before launch:**
  - Hide every row that fails the calorie check (4P + 4C + 9F within ±25%) or has impossible values.
  - Remove duplicates.
  - Mark the 26 template foods plus the top 150 most-prescribed Indian foods as **verified** after a coach or nutritionist checks them.
  - Name raw and cooked versions explicitly ("Rice, raw" / "Rice, cooked").
- **Sources:** the ICMR-NIN Indian Food Composition Tables 2017 values, as compiled in the open-access Indian Nutrient Databank (INDB, 1,095 foods and 1,014 recipes, Anuvaad Solutions), and USDA FoodData Central for the rest. *Confirm INDB's reuse terms in writing first; its page names no licence.* Brand products use their label.
- **New fields per food:**
  - `verified`.
  - `diet_tag` (veg / egg / non_veg / vegan).
  - `aliases` (text[]).
  - `category`.
  - `portions` (jsonb: `[{label:"katori", base_amount:150}]`).
  - `coach_id` (null = shared; set = that coach's custom food).
  - `source`.
- **Food list page:**
  - Coaches see shared foods plus their own, and can add or edit their own.
  - Admins see everything, can edit, verify, merge duplicates and add units.
  - A filter shows "Unverified" and "Fails calorie check".

## 12. Data changes (owner approval and a backup first)

One additive migration, `2026-12-xx_18_meal_items_and_reviews.sql`. No column is removed, and the old data keeps working.
1. `meal_plans.items jsonb null`.
2. The new `food_items` columns from section 11, plus a policy letting coaches insert and update their own custom foods. Shared foods stay admin-only.
3. A `weekly_check_in_reviews` table (weekly_check_in_id, coach_id, reviewed_at). Coaches of the client and admins can read and write it; clients can't.
4. A function `save_meal_plan(p_client uuid, p_pointer jsonb, p_meals jsonb)` that runs as the caller (so today's row security still applies). It replaces the client's rows and updates `active_meal_plan` in one transaction, and returns the saved rows.
5. A data fix: rename the `meal_type` value `'Mid-Morning Snack'` to `'Mid Morning Snack'`.
6. Optional: delete the client's orphan rows for old pointers. This runs inside `save_meal_plan` the first time each client is saved.

The anon key is used only; never the service role key. The owner applies the migration after a backup, then the app code that uses it ships.

**Running plans (27 December 2026):** `2026-12-27_22_running_plans.sql` adds three tables and changes no existing one: `running_plans` (one row per plan, its weeks as one JSON list, at most one active per client), `run_logs` (one row per logged run, with a copy of what was planned) and `run_replies`. It is applied before the code that reads them ships, because Today, Clients and the admin pages read `run_logs`. The steps are in `docs/review/2026-12-27-migration-22-running-plans-runbook.md`.

**Coach profiles (28 December 2026):** `2026-12-28_25_coach_profiles.sql` adds two tables and a private bucket, and changes no existing table: `coach_profiles` (one row per coach), `coach_certificates` (at most 12 per coach) and `coach_media` for the pictures. It is applied before the code that reads them ships, because Coaches reads both tables. The steps are in `docs/review/2026-12-28-migration-25-runbook.md`.

## 13. Later, with a phone app update
- "Or" options per meal (e.g. paneer **or** tofu, quantities matched by calories), like Nutrium's equivalents.
- Different days (training day / rest day plans).
- More than 5 meals or renamed meals (pre-workout).
- Showing the structured items in the phone app with their units.

## 14. Admin
Same shell and components. These are restyles with light layout fixes:
- **Overview:** KPI tiles, check-in activity, package mix, coach workload, client growth.
- **Coaches:** table, "View as coach". Since 28 December 2026 also, under each coach's email, what there is of their profile ("Photo · about · 3 certificates") and how many certificates wait for a check, with a button to the profile. The page's numbers don't wait for this read, and if it fails the line is "–".
- **Clients:** all clients, unassigned first.
- **Business** and **Payouts:** tiles plus tables; amounts in ₹ with tabular figures.
- **Templates (global)** and **Food list (verify)**.
- **Problems** (27 December 2026): what broke for coaches and admins, as the dashboard reports it by itself. Its own design: `docs/superpowers/specs/2026-12-27-error-reports-design.md`.

**Who the numbers are about (26 December 2026):** compliance and attention on the admin pages are about **current clients**, by the rule in section 7, so that an admin sees the same clients needing attention as each coach does.

| Number | Who it counts |
|---|---|
| Compliance (Overview, Coaches, both charts) | Current clients only |
| Needs attention, Level and Score, Attention levels chart | Current clients only |
| Clients, Share of all clients, Packages, Clients over time, New clients | Everyone |
| Retention, Packages ending | As before |
| Workout rate, Satisfaction | As before: they only count clients who sent something, so nobody who is gone pulls them down |

- **A coach without any current client** has no compliance and no attention: "–" with "No current clients", never 0%, "All good" or "Low". Such a coach doesn't count in the averages, isn't in the Attention levels chart, and stands at the end of the compliance charts.
- **Coaches** says under each number of clients how many are current ("8 current").
- **Overview → Coach workload** has a column "Current" after "Clients".
- **Clients** says "Not started" or "Finished" for a client whose coach isn't coaching them now, in the words of the coach's own pages. "Active" means something else: heard from in the last 14 days, by a check-in or a workout. A third filter, "Status", shows Current, Not started or Finished; those three hold only clients with a coach.
- Who is current is only known once the daily and weekly check-ins, the workouts and the coaches' history have all arrived. If one of them can't be read, these numbers are "–" with Retry, and nobody is called finished.
- The three pages read again at every visit and when the admin comes back to the tab (at most once a minute), so that the numbers are those of the coach's Today.

The rule is `stageOf` alone; `standingsOf` in `client/src/lib/admin-standings.ts` applies it to every client who has a coach.

## 15. Responsive and accessibility
- Designed for 1440 and 1280, works at 1024, and is usable on a phone. Coaches can check the queue and a client on a phone; the builder works but is best on a laptop.
- Keyboard: every action reachable, visible focus ring (coral 2px), and the builder's keyboard flow (10.2).
- Contrast AA for text, 3:1 for chips and bars, and colour never the only cue. Tables use `th scope`, and the status chip has a text label.
- Loading uses skeletons shaped like the content. Errors are calm and include Retry. Empty states say what to do next.

## 16. Who builds what

| Phase | What | Who |
|---|---|---|
| 0 | Screenshot harness: fake Supabase plus sample data (like the run in this review), `npm run dash:shots` at 1440/1280/1024/390, light and dark | Claude Code |
| 1 | Theme tokens and fonts, ~12 base components, new shell, Appearance, client URL routes and header | Claude Code |
| 2 | Migration (after approval), food list clean-up script and review file, nutrition engine (pure functions with tests), meal plan builder, templates, publish, conversion of old plans, bug fixes 2.4 | Claude Code |
| 3 | Today and Clients | Claude Code, or Codex with this spec |
| 4 | Client tabs: Check-ins, Progress, Training (restyle), Weekly feedback, Profile | Smaller models, one page per task |
| 5 | Admin pages and Food list page | Smaller models, one page per task |
| 6 | Delete client-only screens once clients use the web app, remove Poppins and unused components | Smaller model |

**Rules for every task (especially for smaller models):**
- Change presentation only, unless the task says otherwise. Don't change queries, mutations, row security or `data-testid`s.
- No new dependencies without a line in the task saying why.
- Use the base components and tokens only, with no hard-coded colours (a lint check enforces this).
- Every task ends with `npm run check`, `npm run build` and the screenshots of the pages it touched, before and after, attached to the pull request.

## 17. Left to the builder
- Exact component file structure and names, chart details within section 5's rules, the skeleton shapes, and copy for minor states, written in the same plain tone.

## 18. Owner decisions needed
1. **Approve the database changes in section 12** (additive, after a backup). The meal builder, "Mark reviewed" and custom foods depend on them.
2. **Who checks the food values?** The ~180 foods to verify need a coach or nutritionist to sign off. I can prepare the review sheet.
