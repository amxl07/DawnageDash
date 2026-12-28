# Coach profile: design

**Status:** approved by the owner on 28 December 2026. Plans: `docs/superpowers/plans/2026-12-28-coach-profile-1-dashboard.md` (database and dashboard) and `…-2-client.md` (the client's app).

## 1. Why

A client pays for a person, and today the app shows only that person's name. With this, a client can see who coaches them: a face, what they are good at, how they work, and what they are certified in.

**The owner's rule:** the profile shows only what somebody filled in. What isn't there isn't mentioned, and what is there looks as if nothing were missing.

**It works when** a profile with a name and a photo looks as finished as one with everything.

## 2. Goals and limits

**Goals**
- Coaches fill in their own profile. Admins can fill in anybody's.
- A client opens it from Home, and wherever their coach's name stands beside a note.
- Certificates can be seen, and say so when Dawnage has checked them.

**Not in this version:** a public page or a link to share, ratings and reviews, a chat, choosing or changing a coach, videos, and booking calls.

**It fails if** a client sees an empty box, a dash, "not added yet" or a drawn face; if a coach's phone number or certificate reaches somebody who isn't their client; or if "Checked by Dawnage" stands beside something nobody checked.

## 3. Ways to build it

**How a gap is handled**
1. **Each part decides for itself, and the layout closes up.** One set of rules says which parts a profile has and in which form. The apps and the dashboard's preview all use it. **Chosen.**
2. **A profile only goes live when it is complete.** Always handsome, but no coach has a photo today, so clients would see nothing for weeks.
3. **Friendly fillers** such as "Riya hasn't added this yet". That is what the owner doesn't want.

**Where it is stored**
1. **Its own table.** Clients may read their coach's profile and nothing else about them. **Chosen.**
2. **More columns on the coach's account.** Clients would need to read that row, and it has the coach's email and phone number.

## 4. What the client sees

**The owner's Figma Make screens decide how it looks when everything is there.** This section says how it behaves when it isn't.

**Where it opens from**
- **Home:** "Your coach Riya Menon ›" under the greeting, with the small round photo.
- **The coach's name and picture** beside a note, a reply or a plan update, in Training, Nutrition and Running.
- The small round picture is the photo, or the first letter as today.

**The rules for gaps**

| Part | When it's there | When it isn't |
|---|---|---|
| Photo | Large, with name and title on it | No frame and no drawing. The name stands large at the top, with the title under it |
| Title | One line under the name | The name alone |
| "Credentials checked by Dawnage" | Only when there are certificates and every one shown is checked | Left out |
| Quick facts: years, clients, reply time | Three stand in a row, two share the row, one is a single line of text | Left out |
| Specialties | Chips | Left out |
| About | The whole text. "Read more" only when it is longer than five lines | Left out |
| How I coach | One line each, all with the same small mark | Left out |
| Certificates | One card each. It opens only if there is a picture or an ID to see. Issuer and year only if given | Left out |
| Achievements | By year, newest first. Without years a plain list. No empty year column | Left out |
| Languages, availability | One card for both, or for the one there is | Left out |
| WhatsApp | The button at the end | Left out, and the page ends with the last part |
| "Coaching with Dawnage since" | The last line | Left out |

- **A heading never stands without something under it,** and the space between two parts is always the same, whatever was left out between them.
- **The sheet is as high as its content.** With little in it, it is a small card at the bottom of the screen, not a tall empty page. With more, it grows to 90% of the screen and scrolls, like the app's other sheets.
- **Only a name:** Home shows "Your coach Riya Menon" as text. There is no arrow and nothing opens, because there would be nothing new to see.
- **No coach yet:** the line isn't there.
- **A photo that can't be loaded,** or no connection: the layout without a photo. No broken picture and no error.
- **Texts are shown as they were typed.** Spaces at the ends and empty lines are dropped before saving, so a line of blanks counts as nothing.

**The certificate** opens over the profile: the picture, the name, the issuer and year, the ID with a copy button, and "Checked by Dawnage on 12 Nov 2026". Each only if it is there.

## 5. What coaches and admins do

**My profile,** a new page for coaches, from the menu under their name. **Admins** open the same page for any coach from Coaches.

- **Every field is optional.** No red stars, and no percentage that says how complete it is.
- **"What your clients see"** stands beside the form, and on a phone behind a button. It follows the same rules, so a coach sees at once how it looks with what they typed.
- **Photo:** choose a picture, then tap the face. Both the large photo and the small round one keep the face in view, and a slider sets how close the small one is.
- **WhatsApp:** the number is typed in or taken over from the account with one tap. Until then clients don't get it. Today they can't see a coach's number, and that stays so unless the coach gives it.
- **Years** are a starting year ("since 2020"), so they stay right by themselves. **Reply time** is chosen from a list: 1, 4 or 12 hours, 1 or 2 days.
- **Save** puts it live at once. If somebody else saved the same profile meanwhile, it says so and overwrites nothing.

| Field | Limit |
|---|---|
| Title | 60 characters |
| Clients coached | a whole number, shown as "140+" |
| Specialties | 8, each 30 characters |
| About | 1,000 characters |
| How I coach | 5 lines, each 80 characters |
| Achievements | 10, each 100 characters, the year if known |
| Certificates | 12: name, and if known issuer, year, ID and a picture |
| Languages | 8 |
| Availability | 60 characters |

**Checking certificates**
- A coach adds a certificate. Clients see it at once, without the seal.
- Every admin gets one alert in the bell: "Riya Menon added a certificate".
- An admin opens it, looks at the picture and presses **Mark as checked**. The seal and the date appear.
- **Any change to a checked certificate takes the seal away** until an admin has looked again. Only admins can give it, and the database enforces that.

## 6. What is stored

One migration, with a backup first and the owner's OK. It only adds. Its number is 25 (24 is the meal logger).

- **`coach_profiles`**, one row per coach: the fields above, the photo's place and the point of the face, who saved it last and when.
- **`coach_certificates`**, one row each: name, issuer, year, ID, the picture's place, when it was checked and by whom.
- **`coach_media`**, a private place for photos and certificate pictures, made small in the browser: a JPEG of at most 1,600 pixels and 1 MB, without the place where it was taken. A picture that a profile or a certificate shows can't be exchanged under the same name, so the seal always belongs to the picture the admin saw. Clients see only files that the profile names.

| | The coach's own clients | The coach | Admin | Everybody else |
|---|---|---|---|---|
| Profile and pictures | Read | Read and write their own | Read and write | Nothing |
| "Checked" | Read | Read | Gives and takes | Nothing |

- When a client changes coach, they see the new coach's profile and no longer the old one's.
- A replaced or removed picture is deleted.
- The profile's words are kept on the phone for reading without a signal. Pictures aren't.

## 7. Order of work

1. **Database and dashboard:** the migration, the shared rules for gaps, My profile with its preview, checking certificates.
2. **Phone and web app:** the line on Home, the profile, the certificate, and the coach's picture beside notes.

Coaches can fill in their profiles after step 1, before any client can see one. The web app has step 2 as soon as it is merged. The phone app needs a new version.

## 8. My calls, to correct if wrong

- **Coaches fill in their own profile, and it goes live without an admin's approval.** Only the seal needs an admin. An admin can change or empty any profile.
- **A certificate that isn't checked is shown, without the seal.** The other way would be to hide it until it is checked.
- **Without a photo there is no stand-in picture.** The drawn face in the Figma file was only a placeholder.
- **"Your coach will be assigned soon"** from the Figma file is left out, because nobody filled it in and it promises something.
- **"Coaching with Dawnage since"** is a field like the others, and isn't worked out from the day the account was made.
- **Nothing tells a coach that their profile is short.** Admins see in Coaches who has one and who hasn't.

## 9. Left to the builder

How the form is grouped at each width, how the face is marked with the keyboard, and the movement of the sheet, which stays short and follows Reduce Motion.
