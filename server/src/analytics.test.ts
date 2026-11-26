import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildAnalytics } from "./analytics";
import type { PracticeSession } from "./store";

function session(overrides: Partial<PracticeSession>): PracticeSession {
  return {
    id: Math.random().toString(36).slice(2),
    date: "2026-09-16T12:00:00",
    sessionType: "Batting",
    duration: 60,
    intensity: "Medium",
    performanceRating: 7,
    fatigueLevel: 5,
    notes: "",
    drills: "",
    balls: 0,
    videoUrl: "",
    ...overrides,
  };
}

describe("buildAnalytics", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-17T12:00:00"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reports no data when there are no sessions", () => {
    expect(buildAnalytics([], "batsman")).toEqual({ hasData: false });
  });

  it("totals minutes by type for the latest week only", () => {
    const result = buildAnalytics(
      [
        session({ date: "2026-09-09T12:00:00", sessionType: "Bowling", duration: 999 }),
        session({ date: "2026-09-15T12:00:00", sessionType: "Batting", duration: 60 }),
        session({ date: "2026-09-16T12:00:00", sessionType: "Bowling", duration: 45 }),
      ],
      "battingAllrounder",
    );

    if (!result.hasData) throw new Error("expected data");
    expect(result.totalMinutes).toBe(105);
    expect(result.minutesByType).toEqual({ Batting: 60, Bowling: 45 });
  });

  it("scores training readiness from minutes, fatigue, and performance", () => {
    const strong = buildAnalytics(
      [session({ duration: 300, fatigueLevel: 4, performanceRating: 8 })],
      "batsman",
    );
    const weak = buildAnalytics(
      [session({ duration: 30, fatigueLevel: 9, performanceRating: 4 })],
      "batsman",
    );

    if (!strong.hasData || !weak.hasData) throw new Error("expected data");
    expect(strong.trainingReadinessScore).toBe(100);
    expect(weak.trainingReadinessScore).toBe(0);
  });

  it("tells the player how many more minutes they need against role targets", () => {
    const result = buildAnalytics(
      [session({ sessionType: "Batting", duration: 60 })],
      "battingAllrounder",
    );

    if (!result.hasData) throw new Error("expected data");
    expect(result.battingStatus).toBe("You need to bat 180 more minutes this week.");
    expect(result.bowlingStatus).toBe("You need to bowl 120 more minutes this week.");
  });

  it("has no bowling target for a pure batsman", () => {
    const result = buildAnalytics([session({})], "batsman");

    if (!result.hasData) throw new Error("expected data");
    expect(result.bowlingStatus).toBeNull();
  });

  it("recommends rest at very high average fatigue", () => {
    const result = buildAnalytics([session({ fatigueLevel: 9 })], "batsman");

    if (!result.hasData) throw new Error("expected data");
    expect(result.fatigueRecommendation).toBe("Tired, take a rest day.");
  });

  describe("insights", () => {
    it("flags week-over-week workload swings of 20% or more", () => {
      const result = buildAnalytics(
        [
          session({ date: "2026-09-09T12:00:00", sessionType: "Bowling", duration: 60 }),
          session({ date: "2026-09-16T12:00:00", sessionType: "Bowling", duration: 90 }),
        ],
        "bowler",
      );

      if (!result.hasData) throw new Error("expected data");
      expect(result.insights).toContain("Your bowling workload increased 50% this week.");
    });

    it("ignores small workload changes", () => {
      const result = buildAnalytics(
        [
          session({ date: "2026-09-09T12:00:00", sessionType: "Bowling", duration: 60 }),
          session({ date: "2026-09-16T12:00:00", sessionType: "Bowling", duration: 65 }),
        ],
        "bowler",
      );

      if (!result.hasData) throw new Error("expected data");
      expect(result.insights.some((i) => i.includes("workload"))).toBe(false);
    });

    it("flags skills not trained in 7 or more days, and skills never logged", () => {
      const result = buildAnalytics(
        [
          session({ date: "2026-09-16T12:00:00", sessionType: "Batting" }),
          session({ date: "2026-09-06T12:00:00", sessionType: "Fielding" }),
        ],
        "batsman",
      );

      if (!result.hasData) throw new Error("expected data");
      expect(result.insights).toContain("You haven't trained fielding in 11 days.");
      expect(result.insights).toContain("You haven't logged any bowling sessions yet.");
    });
  });
});
