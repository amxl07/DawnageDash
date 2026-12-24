import { test } from "node:test";
import assert from "node:assert/strict";
import { checkInsPerDay, checkInsOn, clientsPerMonth, coachName, hasWorkoutDays, packageShares, rateTone } from "../client/src/lib/admin-overview";

test("a rate is a word with its tone, on the limits the dashboard has always had", () => {
  assert.deepEqual(rateTone(80), { tone: "success", label: "Good" });
  assert.deepEqual(rateTone(79), { tone: "warning", label: "Fair" });
  assert.deepEqual(rateTone(50), { tone: "warning", label: "Fair" });
  assert.deepEqual(rateTone(49), { tone: "danger", label: "Low" });
});

const of = (...types: (string | null)[]) => types.map((package_type) => ({ package_type }));

test("packages: old names count with the new ones, none and unknown as no package, and the shares add up to 100", () => {
  assert.deepEqual(
    packageShares(of("premium", "elite", "standard", "intermediate", "basic", "beginner", null, "trial")).map((p) => [p.name, p.count, p.share]),
    [["Elite", 2, 25], ["Standard", 2, 25], ["Beginner", 2, 25], ["No package", 2, 25]],
  );
  for (const types of [["elite", "standard", "beginner"], ["elite", "elite", "standard", "standard", "beginner", "beginner", null]]) {
    assert.equal(packageShares(of(...types)).reduce((sum, p) => sum + p.share, 0), 100);
  }
  assert.deepEqual(packageShares(of("elite")).map((p) => p.name), ["Elite"]);
  assert.deepEqual(packageShares([]), []);
});

test("check-ins are counted by the local day, not the day in London", () => {
  process.env.TZ = "Asia/Kolkata";
  const now = new Date("2026-12-19T20:00:00Z"); // 20 December, 1:30 in India
  const rows = [{ date: "2026-12-20" }, { date: "2026-12-19" }, { date: "2026-12-19" }, { date: "2026-10-22" }, { date: "2026-10-21" }];
  assert.equal(checkInsOn(rows, now), 1);
  const days = checkInsPerDay(rows, now);
  assert.equal(days.length, 60);
  assert.deepEqual([days[0], days[58], days[59]], [{ date: "2026-10-22", count: 1 }, { date: "2026-12-19", count: 2 }, { date: "2026-12-20", count: 1 }]);
});

test("clients by month: every month up to this one, the quiet ones as no sign-ups", () => {
  const clients = [{ created_at: "2026-09-10T08:00:00Z" }, { created_at: "2026-09-11T08:00:00Z" }, { created_at: "2026-11-02T08:00:00Z" }, { created_at: null }];
  assert.deepEqual(clientsPerMonth(clients, new Date("2026-12-19T08:00:00Z")), [
    { month: "2026-09-01", added: 2, total: 2 },
    { month: "2026-10-01", added: 0, total: 2 },
    { month: "2026-11-01", added: 1, total: 3 },
    { month: "2026-12-01", added: 0, total: 3 },
  ]);
  assert.equal(clientsPerMonth([{ created_at: "2026-12-02T08:00:00Z" }], new Date("2026-12-19T08:00:00Z")).length, 1);
  assert.deepEqual(clientsPerMonth([], new Date()), []);
});

test("a coach is named in full, with the email only when there is no name", () => {
  assert.equal(coachName({ full_name: "Riya Menon", email: "riya@example.invalid" }), "Riya Menon");
  assert.equal(coachName({ full_name: " ", email: "riya@example.invalid" }), "riya@example.invalid");
  assert.equal(coachName({}), "Unknown");
});

test("a workout rate needs a day that isn't rest", () => {
  assert.equal(hasWorkoutDays([{ workout_status: "rest_day" }, { workout_status: null }]), false);
  assert.equal(hasWorkoutDays([{ workout_status: "No" }]), true);
});
