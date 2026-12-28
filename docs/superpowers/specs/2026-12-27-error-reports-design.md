# Error reports: the dashboard says by itself when something breaks

**Status:** approved by the owner on 27 December 2026, with "anything the database refuses" included.

## Why

When a page breaks for a coach, they see "Something went wrong" and nobody else finds out. A request the database refuses can go unnoticed even by the coach: claims made by an admin were lost that way until migration 21. The owner should hear about a fault before a coach has to tell them, and be able to pass it on to be fixed.

## What it does

**What is reported,** for coaches and admins:
- a page that can't be shown;
- an error in a page that nothing else handled, also when the page only says "Couldn't load…" and the cause is a mistake in the code;
- anything the database refuses, reading or saving.

**What isn't:**
- a lost connection, a site that is down, a session that ended, and a page whose code went away with a release (the app handles that itself);
- refusals the pages expect and explain: "it is already there" (23505), "exactly one row" (PGRST116), the save functions' own words about what to fix (22023), and a running plan that changed meanwhile (55000);
- anything while developing;
- anything before signing in, and anything of a client. Without that rule anybody on the internet could fill the table.

**Problems**, a new page in the admin's menu, open ones first:

```
Problems                                2 open

Clients couldn't be shown               Open
Riya Menon and 1 other · 4 times
Last: today, 10:15    [Copy report] [Mark as fixed]
```

- The same problem is one entry, with how often it happened and for whom, and its technical message in small print. For something the database refused, it also says what was asked last. One browser reports the same problem at most once a minute, so the number can be too low.
- **Alert:** every admin gets one in the bell when a problem is new, and one when it comes back after "Mark as fixed". Never one per time. It isn't pushed to phones, because that goes through another company.
- **Copy report** gives text to paste to whoever fixes it: what, where, when, the version and the technical message. It doesn't say who it happened to, and has no ids. A message can still hold a word that somebody typed.
- **Mark as fixed** can be taken back with "Open again".
- On a client's page, "Open this client" goes to that client, because a fault often depends on one client's data.

**What is saved:** the kind, the page, the technical message, where in the code, the version, the first and last time, how often, and who. Ids, email addresses, long numbers and quoted values are taken out of the message before it leaves the browser. What a coach typed isn't saved on purpose; a database message can still quote part of it. Only admins can read it. An entry is deleted 90 days after it last happened. The list holds 500: after that a new problem takes the place of the one that was fixed first, and if none is fixed it is left out.

## Goals, non-goals, anti-goals

- **Goal:** the owner knows about a fault the same day, without a coach saying so.
- **Not included:** the phone app and the clients' web app (they have their own reports), email or push alerts, statistics.
- **It must never** break or slow a page, hold back a reload, report itself in a circle, or need migration 23 to be there for the dashboard to work.

## Approaches

1. **Own table in Supabase (the owner's choice).** No extra cost and no data at another company. It can't report while the database is down, and has no search or grouping beyond what we build.
2. **An outside service such as Sentry.** Better tools, but it needs an account and sends error details away. Not chosen.

Within the first: one row per problem with a counter, written by one database function, rather than one row per time it happens. A page that fails in a loop can then never fill the table, and the bell can say it once.

## Left to the builder

Names of files, limits (how often one browser reports the same thing, how many entries the table keeps), and the look of the page within the dashboard's own building blocks.
