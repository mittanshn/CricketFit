import { describe, expect, it } from "vitest";
import { buildTodaysPlan } from "./todaysPlan";
import type { PlayerProfile } from "./profileStore";
import type { ReadinessEntry } from "./readinessStore";
import type { DayPlan } from "./planStore";

const profile: PlayerProfile = {
  onboarded: true,
  role: "bowler",
  skillLevel: "intermediate",
  focus: "",
  weeklyAvailability: 4,
  upcomingMatchDate: null,
  weeklyTargets: { sessions: 4, minutes: 240, balls: 200, fitnessSessions: 2 },
};

const fresh: ReadinessEntry = { date: "2026-09-17", soreness: 1, energy: 9, sleep: 9, pain: 0 };
const depleted: ReadinessEntry = { date: "2026-09-17", soreness: 8, energy: 2, sleep: 3, pain: 2 };
const painful: ReadinessEntry = { date: "2026-09-17", soreness: 2, energy: 8, sleep: 8, pain: 8 };

function plan(overrides: Partial<DayPlan>): DayPlan {
  return { date: "2026-09-17", sessionType: "Batting", exercises: [], ...overrides };
}

describe("buildTodaysPlan", () => {
  it("returns a rest day with no sessions when the planner says Rest", () => {
    const result = buildTodaysPlan(profile, fresh, plan({ sessionType: "Rest" }));

    expect(result.isRestDay).toBe(true);
    expect(result.cricketSession).toBeNull();
    expect(result.fitnessWorkout).toBeNull();
  });

  it("picks a role-based cricket session when nothing is planned", () => {
    const result = buildTodaysPlan(profile, fresh, null);

    expect(result.cricketSession?.source).toBe("role");
    expect(result.cricketSession?.sessionType).toBe("Bowling");
  });

  it("uses the planner's session type and exercises when a day is planned", () => {
    const result = buildTodaysPlan(
      profile,
      fresh,
      plan({
        sessionType: "Batting",
        exercises: [{ id: "1", name: "Nets", detail: "Playing spin" }],
      }),
    );

    expect(result.cricketSession?.source).toBe("plan");
    expect(result.cricketSession?.sessionType).toBe("Batting");
    expect(result.cricketSession?.exercises).toEqual([{ name: "Nets", detail: "Playing spin" }]);
  });

  it("recommends strength when the player is fresh", () => {
    expect(buildTodaysPlan(profile, fresh, null).fitnessWorkout?.category).toBe("Strength");
  });

  it("recommends recovery when the player is depleted", () => {
    expect(buildTodaysPlan(profile, depleted, null).fitnessWorkout?.category).toBe("Recovery");
  });

  it("recommends recovery on high pain even if energy and sleep are good", () => {
    expect(buildTodaysPlan(profile, painful, null).fitnessWorkout?.category).toBe("Recovery");
  });

  it("forces a recovery workout on a planned Stretching & Mobility day", () => {
    const result = buildTodaysPlan(profile, fresh, plan({ sessionType: "Stretching & Mobility" }));

    expect(result.cricketSession).toBeNull();
    expect(result.fitnessWorkout?.category).toBe("Recovery");
  });

  it("drops the cricket session on a planned Fitness day but still recommends a workout", () => {
    const result = buildTodaysPlan(profile, fresh, plan({ sessionType: "Fitness" }));

    expect(result.cricketSession).toBeNull();
    expect(result.fitnessWorkout).not.toBeNull();
  });
});
