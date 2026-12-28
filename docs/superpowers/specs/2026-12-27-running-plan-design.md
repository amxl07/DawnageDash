# Running plan: design

Status: approved by the owner on 27 December 2026. First of three new features. The meal logger and the coach profile get their own designs.

## 1. Why

Some clients run as well as lift. Today their coach keeps the runs in a spreadsheet: the plan, the client's log of each run, and the coach's feedback. The app knows nothing about it. After this, the plan, the log and the feedback are in Dawnage, for the coach and the client.

**It works when** a coach can stop using the spreadsheet: every column of it has a place here or is worked out by the app.

| In the spreadsheet | In Dawnage |
|---|---|
| Session, workout ("Zone 2"), volume, intensity, target effort | The coach sets them for each run |
| Date, distance, time, heart rate, effort, pain, notes | The client logs them |
| Average pace | Worked out from distance and time |
| Coach's feedback on a run | The coach's reply under the run |
| Coach's feedback on a week | A note on the week |
| Runs done, average effort, pain flags | Worked out for each week |
| Strength sessions done | Counted from the workouts already logged |
| Client's reflection on the week | Already there: the weekly check-in |

## 2. Goals and limits

**Goals**
- A coach makes an 8-week plan with two runs a week in about two minutes.
- A client logs a run in under a minute, also without a signal.
- Pain reaches the coach the same day.

**Not in this version:** GPS tracking, a run timer, Apple Health, Strava or a watch, runs that aren't in the plan, running templates, copying a plan to another client, and miles.

**It fails if** a logged run is lost, if a coach's change alters what a client was asked to do in a run already logged, or if clients who don't run see anything new.

## 3. Ways to build it

- **A. Its own plan and its own log (chosen).** One record holds a client's whole running plan. Each logged run is a record of its own. The plan is saved in one step, so a lost connection can't leave half a plan.
- **B. Runs as workout days in the strength plan.** Less to build, but a strength plan is the same every week and has no weekdays, so "25 minutes in week 1, 35 in week 5" can't be said. Runs would also disturb the sets, volume and personal bests.
- **C. A record for every planned run.** Easy to query, but saving an 8-week plan writes 16 records or more, and a lost connection could leave some of them out. That fault has happened here before, with workout plans.

## 4. What the client sees

**How it looks** is in `mobile/design-reference/figma-make-running/`, the owner's Figma Make file with a picture of every screen. This section says how it behaves. What was built differently from the pictures, and why, is in the table "Where the design changes, and why" of `docs/superpowers/plans/2026-12-28-running-plan-2-client.md`.

**Only a client with a running plan sees any of this.** Then Training has three parts: Strength · Running · History.

**Running**
- **Today's run**, large: "Run 1 · Zone 2", 25 min, the intensity if there is one, the target effort and the coach's note. The button is "Log run". On a day without a run it shows the next one.
- **The weeks**, as a path. Each shows its runs as done, to do or missed. Tapping a week opens it.
- **The open week:** the coach's note for it, its runs on their days, and one line for strength, "Strength this week: 2 of 4".
- **"Same effort, faster":** the average pace of the Zone 2 runs, week by week. It appears once two weeks have one.

**Log run**
- **Distance** (km) and **time**. The pace appears while they type.
- **Effort**, 1 to 10, with the target marked.
- **Pain:** No or Yes. Yes asks where, and how bad: mild, moderate or severe.
- **Average heart rate** and **notes** are optional. The date is today and can be changed to an earlier day.
- A pace outside 3:00 to 12:00 per km asks "Check distance or time". It doesn't stop the save.
- **Without a signal** the run is kept on the phone and sent later, as workouts are. It says so.
- The client can correct a logged run later.

**After logging,** the run shows planned against done, and the coach's reply once there is one.

**Home** shows today's run under the strength session, until it is logged.

**Rules**
- A run can be done on any day of its week. It counts as missed only when its week is over. A missed run can still be logged.
- Weeks run from Monday to Sunday, as in the weekly check-in.
- After the last week it says "Plan complete", with the total runs and distance. The runs stay readable.

## 5. What the coach sees

On the client's page, Training gets the choice **Strength | Running**.

**Making a plan**
1. First Monday, number of weeks (1 to 24) and the days for running (at most one run a day).
2. Week 1: for each run its type, minutes or kilometres, intensity (optional), target effort (optional) and a note (optional). Types offered: Zone 2, Easy, Long, Tempo, Intervals, Recovery. Any other word can be typed.
3. **"Copy week 1 to all weeks"**. Then any week can be changed.
4. **Publish.** The client gets a notice.

**While it runs**
- Each week: runs done, distance, average effort, pain flags, strength sessions done.
- Each run: planned against done, pain in red, the client's notes and a box for the reply.
- The plan can be changed at any time. A run already logged can't be changed or removed.
- "End plan" stops it. A client has one running plan at a time, and a new one ends the old one.

**What tells the coach**
- An alert for each logged run: "Asha logged a run". With pain: "Asha reported pain on a run (moderate)". It opens the run.
- A dot on Training while a run waits for a reply.

**The rest of the dashboard**
- A logged run keeps someone a **current client**, as a workout does.
- A first run starts the program, as a first workout does.
- Pain on a run doesn't change the attention score in this version.

## 6. What is stored

Migration 22, with a backup first and the owner's OK. It only adds.

**`running_plans`**, one row per plan:
- the client, who made it, the first Monday, `active` or `ended`, created and updated times;
- `weeks`: a list, each with its note and its runs. A run has an id, a weekday (1 to 7), a type, minutes or kilometres, intensity, target effort and a note;
- at most one active plan per client. The database refuses a list that isn't in this shape.

**`run_logs`**, one row per logged run:
- its id, made on the phone, so sending it twice can't make two;
- the client, the plan, the run's id and week, and **a copy of what was planned**, so that a later change to the plan can't rewrite it;
- date, distance (0.1 to 100 km), time (1 minute to 10 hours), heart rate (40 to 230), effort (1 to 10), pain, where, notes;
- one log per planned run.

**`run_replies`**, one row per logged run: the coach's words, who and when. It is separate, so that a client can't change a reply and a coach can't change a log.

**Who may do what**

| | Client | Their coach | Admin |
|---|---|---|---|
| Plan | Reads their own | Reads and writes | Reads and writes |
| Log | Reads and writes their own | Reads | Reads |
| Reply | Reads | Reads and writes | Reads |

- When a client changes coach, the new coach sees all of it.
- "Export my data" and "Delete my account" cover all three.
- If somebody else changed the plan meanwhile, saving says so and overwrites nothing.

## 7. Order of work

1. **Database and dashboard:** migration 22, the coach's side, the alerts, the current client rule.
2. **Phone and web app:** Running, Log run, Home.

The web app has it as soon as it is merged. The phone app needs a new version. An older one doesn't show the plan, so the coach's page says so next to Publish until the new version is out.

## 8. My calls, to correct if wrong

- Kilometres only, as in the spreadsheet.
- Strength is a count for the week, not a weekday, because strength plans have no weekdays.
- One alert per logged run. With two or three runs a week per client that stays readable.
- The run timer from the earlier screens waits for a later version. A countdown that keeps going with the screen off needs its own work.
- The coach can't log a run for a client.

## 9. Left to the builder

The names of files and components, the order of the two pull requests' tasks, and small texts in the app's own tone.
