# Figma Make prototype, coach profile: read-only reference copy

**Copied on:** 2026-12-28, from the owner's Figma Make file. React and CSS for the web, with a made-up coach. Only the part about the coach is here. The colours, the logo and everything around it are in `../figma-make/`.

- `src/coach.tsx`: `HomeCoach` (the line on Home), `CoachProfile` (the sheet), `CoachSection`, `CoachCertificateView`, the icons in `CoachMark`. It doesn't run by itself.
- `src/coach.css`: the classes that start with `coach-`.

**Screens** (390 px wide, light):

| Picture | Shows |
|---|---|
| `c1-home` | Home with "Your coach" under the greeting |
| `c2-coach` | The top of the profile: photo, name, title, the check, quick facts, specialties |
| `c3-coach` | Specialties, About, How I coach, Certifications |
| `c4-coach` | Certifications, Achievements, Languages and Availability, WhatsApp |
| `c6-certificate` | One certificate |

**Only a placeholder, and never to be shown to anybody:**
- **The drawn face** (`CoachPortrait`). Without a photo there is no picture at all.
- **The drawn certificate** and "Sample credential details for this preview."
- "Your coach will be assigned soon" and "WhatsApp contact isn't available in this preview."
- The facts, specialties, texts, languages and hours, which are fixed in the prototype. In the app each is there only when the coach filled it in.

**Rules:**
- **Do not edit, and never import it.** The screens are re-created by hand.
- **Where the app differs on purpose:** the table in `docs/superpowers/plans/2026-12-28-coach-profile-2-client.md`.
