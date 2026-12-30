# Meal logger: design

**Status:** approved by the owner on 28 December 2026. Part 1, the database and the coach's side: `docs/superpowers/plans/2026-12-28-meal-logger-1-coach.md`, live since 29 December. Part 2, the client's screens: `docs/superpowers/plans/2026-12-29-meal-logger-2-client.md`, live in the web app since 30 December. Part 3, sensible amounts and late meals: `docs/superpowers/plans/2026-12-30-meal-logger-3-amounts.md`. It switches the meal logger on for clients and coaches: in the web app when it is merged, in the phone app from its next version on.

## 1. Why

A coach writes a meal plan and never sees what became of it. Clients can type one calorie number into the daily check-in, and that is all.

With this, a client says what they ate, meal by meal, with a photo if they like. The coach sees it next to the plan and can answer.

**It works when** logging a planned meal takes one tap and logging anything else takes under a minute, and when a coach can look over a client's week on one page.

## 2. Goals and limits

**Goals**
- Each planned meal is logged as eaten, as something else, or as skipped.
- Something else means picking the food and the amount. The numbers fill in. A food that isn't on the list is typed in with its numbers.
- The coach sees the photos, the foods and the difference to the plan, and can like or answer.
- Everything can be logged without a signal.

**Not in this version:** recognising food in a photo, barcodes, a chat under a meal, meal reminders, copying a day, recipes, water, and streaks or prizes.

**It fails if** clients get wrong numbers from the food list, if a logged meal is lost, if a photo can be seen by anyone but the client, their coach and admins, or if the words make someone feel judged for eating.

## 3. Before it can go live: the food list

**Done on 28 December 2026: the full USDA list is live.** What follows is why it had to be.

**The food list wasn't ready for clients.** Only a small part of it was verified, and that part had no cooked rice, no chapati and no curry. About a third of the older, hand-typed foods have calories that don't fit their protein, carbs and fat. A coach can see that and choose another food. A client can't.

So **clients see only verified foods**, the foods of their own plan, and foods they typed in themselves. And **the full USDA list goes live before the meal logger is switched on** (`docs/review/food-import-runbook.md`, without the Indian Nutrient Databank until its authors agree). Kerala dishes that USDA doesn't have are typed in by the client until then.

The meal logger can be built meanwhile.

## 4. Ways to build it

**How a client finds a food**
1. **The list is kept on the phone, with the search that coaches already use.** It works without a signal, and "egg" finds the egg first. The first download is a few hundred kilobytes. **Chosen.**
2. **The server searches with each letter.** Nothing to download, but no search without a signal, and a second search to look after.
3. **An outside food service.** More brands, but it costs money, sends what clients eat to another company, and its numbers aren't ours to check.

**What "I ate it" stores**
1. **A copy of the planned meal, with its totals.** It works for every plan, also for those written as text, and a later change to the plan doesn't rewrite the past. **Chosen.**
2. **A link to the plan.** Smaller, but publishing a plan replaces its meals, so the link would break.

## 5. What the client sees

**The owner's Figma Make screens decide how it looks.** This section says what is on them and how it behaves.

**Nutrition has two parts, Today and Plan.** Plan is today's page, unchanged.

**Today**
- **Seven days,** today last. Earlier days can still be logged or corrected.
- **The day in numbers:** meals on plan ("3 of 5"), calories and protein against the plan, and "Your coach sees your meals."
- **The meals of the plan,** each with its text and calories. The next one that isn't logged stands out and has three buttons: **Ate as planned · Something else · Skipped**. The others open them with a tap.
- **"Anything else":** one more card for what was eaten outside the plan.
- **A logged meal** shows its photo, what it was, and the coach's like or reply. A photo or a note can be added to any of them, also to "Ate as planned". It can be changed, or taken back as long as the coach hasn't answered.

**Something else**
- **A photo,** from the camera or the gallery. It is optional.
- **Foods.** The search starts with the plan's foods and what they ate lately. A plan made of foods starts with those foods filled in, so only the amounts change. A plan written as text shows its text above.
- **Amounts** in grams or ounces, and in pieces, slices or cups where the food has them, with − and +. A food that is added without an amount starts with one household portion: 1 cup of chai, 1 slice of bread, 1 medium banana. Spices, oil and sugar start at 5 g, and rich food without such a portion at 30 g.
- **What people eat comes first:** flour is last unless they look for it, "tea" starts with the two teas they drink, and after "2 …" come first the foods that can be counted.
- **"Not on the list?"** Name and calories; protein, carbs and fat if they know them. It is offered again next time.
- **Cooking oil:** None, 1 tsp, 1 tbsp, More. Nothing is chosen for them.
- **"This meal"** against the planned one, and a note for the coach.
- **Only a photo is enough.** Then the meal says "No numbers", and the day says that one meal has none. A missing number is never shown as 0.

**Without a meal plan** the same five meals are there with **Log meal**. There are no targets and no "on plan".

**Home** has a small Meals card with the next meal, for clients who have a meal plan.

**The daily check-in** takes calories, protein, carbs and fat from the logged meals of that day:
- When every planned meal is logged and has numbers, they are filled in and marked "From your meals". The client can change them.
- Otherwise a button offers what there is: "Use 1,240 kcal from 3 meals".
- When the check-in was sent before the last meal was logged and has no calories, the app offers to add them. It never changes a sent check-in by itself.
- When a meal was logged or changed after a check-in that has calories, and the day now differs from it by 50 kcal or more, the app offers to bring it up to date. It asks once for each number, and says neither is wrong.
- Both offers come up right below the card of the meal that the client has just logged or changed, by a tap or on its page, because that is where they look. The page scrolls only as far as it takes to show all of the offer. When Nutrition is opened anew, or another day is chosen, it is at the top. It is never in both places.

**Rules**
- **On plan:** eaten as planned, or something else within 10% of the meal's calories ("Close to plan"). Everything else reads "Different", in grey.
- **No red, no warning and no praise for eating less.** The words say what was eaten, never whether it was good.
- **Without a signal** a meal is kept on the phone and sent later. In the phone app its photo is too. In the web app a photo waits only while the page is open, and the page says so.

## 6. What the coach sees

**A client's Nutrition tab starts with "Meals logged".**
- **One week on a page:** a row per day with the meals on plan, calories and protein against the plan, and small photos.
- **A day opened:** each meal beside what was planned, its foods, the photo large on a tap, and the client's note.
- **A like, or a reply.** The coach can change or delete their reply. An admin reads, and doesn't answer.
- Foods that a client typed in are marked, because nobody has checked their numbers.
- **A client who has never logged a meal:** the page says so, and where clients log them. An empty week of somebody who has logged before says only that nothing was logged that week.

**What tells the coach:** one alert a day per client at most, for the first meal of that day with a photo, other foods or a note. "Ate as planned" and "Skipped" send none. **The client** gets an alert for a reply, and none for a like.

**A logged meal keeps a client current,** as a check-in, a workout or a run does. **It doesn't start their program:** tapping a meal on the first evening shouldn't start a package. A check-in, a workout or a run still does.

## 7. What is stored

One migration, with a backup first and the owner's OK. It only adds. Its number is 24: 22 is the running plans and 23 the Problems page.

**`meal_logs`**, one row per client, day and meal:
- an id made on the phone, so sending it twice can't make two;
- the day, and which of the five meals, or "Extra";
- `as_planned`, `other` or `skipped`;
- a copy of the planned meal, which can't be changed afterwards;
- the foods with amounts and a copy of their values, in the shape of the meal plan's items; or a typed food with its own numbers;
- calories, protein, carbs and fat, each empty when it isn't known;
- the photo's place, and the note.

**`meal_replies`**, one row per logged meal: the like, the words, who and when. It is separate, so that a client can't change a reply and a coach can't change a meal.

**`meal_photos`**, a private place for the photos, with the rules of the progress photos. One photo per meal, made small on the phone (at most 1,080 pixels, about 100 KB), without the place where it was taken.

**Photos are deleted after 60 days. The foods and numbers stay.** A small job on the server does it every night. One client who photographs four meals a day needs about 25 MB with this, and would need 150 MB a year without it.

| | Client | Their coach | Admin |
|---|---|---|---|
| Meal and photo | Reads and writes their own | Reads | Reads |
| Reply | Reads | Reads and writes | Reads |

- When a client changes coach, the new coach sees all of it.
- "Export my data" covers meals, replies and photos. "Delete my account" removes them, photos included.

## 8. Order of work

1. **The full food list** goes live, after the owner's review.
2. **Database and dashboard:** the migration, the food search and its units moved to where both apps can use them, "Meals logged", replies and alerts. Hidden until step 3.
3. **Phone and web app:** Today, logging a meal, Home and the check-in. This switches it on.
4. **Later:** recognising food in a photo, barcodes, copying a day.

The web app has it as soon as it is merged. The phone app needs a new version.

## 9. My calls, to correct if wrong

- **Clients see only verified foods.** The old hand-typed ones stay for coaches.
- **No chat under a meal.** The Figma screens have a reply field for the client. The coach answers once per meal, and WhatsApp is there for the rest. A chat would need its own alerts, unread marks and a place in the dashboard.
- **"Something else" instead of "Snap it"** on the middle button, because a photo is only one way to do it.
- **"Different" instead of "Off plan".**
- **No meal times.** Plans have none, so the next meal stands out by its order, not by the clock.
- **"Anything else" and logging without a plan** aren't in the request. Without them a day's total would be too low, and clients without a plan would have nothing to do here.
- **60 days** for photos, **10%** for "Close to plan", and one alert a day per client.

## 10. Left to the builder

How the seven days and the coach's week look at each width, how the photo waits on the phone, and how often the food list is refreshed. The numbers of a food are never typed over by a client: a wrong one is reported to the coach in the note.
