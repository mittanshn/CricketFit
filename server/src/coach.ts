import Anthropic from "@anthropic-ai/sdk";
import { getSessions } from "./store";
import { getGames } from "./gameStore";
import { getProfile, PlayerRole } from "./profileStore";
import { getPlansInRange } from "./planStore";
import { buildAnalytics, Role } from "./analytics";

let cachedClient: Anthropic | null | undefined;

function getAnthropicClient(): Anthropic | null {
  if (cachedClient !== undefined) return cachedClient;

  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    cachedClient = null;
    return cachedClient;
  }

  try {
    cachedClient = new Anthropic();
  } catch {
    cachedClient = null;
  }
  return cachedClient;
}

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function mapRoleForAnalytics(role: PlayerRole): Role {
  if (role === "wicketkeeper") return "battingAllrounder";
  return role;
}

function buildCoachContext(): string {
  const profile = getProfile();
  const sessions = [...getSessions()].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );
  const games = [...getGames()].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );

  const today = new Date();
  const weekAhead = new Date(today);
  weekAhead.setDate(today.getDate() + 7);
  const monthAgo = new Date(today);
  monthAgo.setDate(today.getDate() - 30);
  const plans = getPlansInRange(toDateKey(monthAgo), toDateKey(weekAhead));

  const analytics =
    sessions.length > 0 ? buildAnalytics(sessions, mapRoleForAnalytics(profile.role)) : null;

  // Pre-computed facts so the model doesn't have to count or date-math over raw JSON,
  // which small local models do unreliably.
  const latest = sessions[0];
  const weekStart = analytics?.latestWeek ?? null;
  const sessionsThisWeek = weekStart
    ? sessions.filter((s) => toDateKey(new Date(s.date)) >= weekStart)
    : [];
  const daysSinceLast = latest
    ? Math.floor((today.getTime() - new Date(latest.date).getTime()) / 86_400_000)
    : null;
  const quickFacts: string[] = [`Today's date: ${toDateKey(today)}`];
  if (latest) {
    quickFacts.push(
      `Most recent session: ${toDateKey(new Date(latest.date))} (${daysSinceLast} days ago), ` +
        `${latest.sessionType}, ${latest.duration} min, intensity ${latest.intensity}, ` +
        `performance ${latest.performanceRating}/10, fatigue ${latest.fatigueLevel}/10, ` +
        `notes: "${latest.notes}"`,
    );
  }
  if (weekStart) {
    quickFacts.push(
      `Sessions in the week starting ${weekStart}: ${sessionsThisWeek.length} ` +
        `(${sessionsThisWeek.map((s) => s.sessionType).join(", ") || "none"})`,
    );
  }

  const lines: string[] = [
    "## Quick Facts (already counted for you; trust these over your own counting)",
    ...quickFacts,
    "",
    "## Player Profile",
    JSON.stringify(profile),
    "",
    `## Practice Sessions (${sessions.length} total, most recent first, capped at 60)`,
    JSON.stringify(sessions.slice(0, 60)),
    "",
    `## Games (${games.length} total, most recent first)`,
    JSON.stringify(games),
    "",
    "## Weekly Plans (last 30 days through next 7 days)",
    JSON.stringify(plans),
  ];

  if (analytics) {
    lines.push("", "## This Week's Analytics Summary", JSON.stringify(analytics));
  }

  return lines.join("\n");
}

export type CoachMessage = { role: "user" | "assistant"; content: string };

export type CoachProvider = "ollama" | "anthropic";

const DEFAULT_OLLAMA_URL = "http://localhost:11434";
const DEFAULT_OLLAMA_MODEL = "llama3.1:8b";
// Ollama's default context window is small and silently truncates long prompts, so ask for more.
const OLLAMA_CONTEXT_TOKENS = 16384;

/** Defaults to the free, local Ollama provider. Set COACH_PROVIDER=anthropic to use Claude. */
export function getCoachProvider(env: NodeJS.ProcessEnv = process.env): CoachProvider {
  return env.COACH_PROVIDER?.trim().toLowerCase() === "anthropic" ? "anthropic" : "ollama";
}

const SYSTEM_INSTRUCTIONS =
  "You are the CricketFit AI Coach, embedded in a cricket training app, talking to one player. " +
  "Use the data below for every fact about the player: cite real numbers, dates, and notes, " +
  "and never invent any. Weight the most recent sessions and games most heavily. " +
  "When the player asks for advice (technique, fitness, endurance, recovery), combine their " +
  "data with general cricket coaching knowledge and give 2 to 4 concrete, specific suggestions, " +
  "making clear which parts come from their data and which are general advice. " +
  "Don't recommend more training load when their recent fatigue is high. For pain or " +
  "injury, suggest seeing a physio or doctor. Keep answers concise and encouraging, like a " +
  "coach. If the data doesn't cover a factual question, say so instead of guessing.\n\n";

export async function callOllama(
  system: string,
  messages: CoachMessage[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<string> {
  const baseUrl = (env.OLLAMA_URL || DEFAULT_OLLAMA_URL).replace(/\/+$/, "");
  const model = env.OLLAMA_MODEL || DEFAULT_OLLAMA_MODEL;

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        options: { num_ctx: OLLAMA_CONTEXT_TOKENS },
        messages: [{ role: "system", content: system }, ...messages],
      }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    throw new Error("OLLAMA_UNREACHABLE");
  }

  if (response.status === 404) {
    throw new Error("OLLAMA_MODEL_MISSING");
  }
  if (!response.ok) {
    throw new Error(`Ollama returned ${response.status}`);
  }

  const data = (await response.json()) as { message?: { content?: string } };
  return data.message?.content ?? "";
}

async function callAnthropic(system: string, messages: CoachMessage[]): Promise<string> {
  const anthropic = getAnthropicClient();
  if (!anthropic) {
    throw new Error("NOT_CONFIGURED");
  }

  const response = await anthropic.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 1024,
    output_config: { effort: "medium" },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages,
  });

  const textBlock = response.content.find((block) => block.type === "text");
  return textBlock && textBlock.type === "text" ? textBlock.text : "";
}

export async function askCoach(question: string, history: CoachMessage[]): Promise<string> {
  const provider = getCoachProvider();

  // Fail fast on a missing Anthropic key before reading any data.
  if (provider === "anthropic" && !getAnthropicClient()) {
    throw new Error("NOT_CONFIGURED");
  }

  const system = SYSTEM_INSTRUCTIONS + buildCoachContext();
  const messages: CoachMessage[] = [
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: question },
  ];

  return provider === "anthropic"
    ? callAnthropic(system, messages)
    : callOllama(system, messages);
}
