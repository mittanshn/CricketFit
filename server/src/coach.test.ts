import { afterEach, describe, expect, it, vi } from "vitest";
import { callOllama, getCoachProvider } from "./coach";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getCoachProvider", () => {
  it("defaults to the free local Ollama provider", () => {
    expect(getCoachProvider({})).toBe("ollama");
    expect(getCoachProvider({ COACH_PROVIDER: "something-else" })).toBe("ollama");
  });

  it("uses Anthropic only when explicitly selected", () => {
    expect(getCoachProvider({ COACH_PROVIDER: "anthropic" })).toBe("anthropic");
    expect(getCoachProvider({ COACH_PROVIDER: " Anthropic " })).toBe("anthropic");
  });
});

describe("callOllama", () => {
  it("sends the system prompt, history, and a larger context window, and returns the reply", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ message: { content: "Nice work on your yorkers." } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const reply = await callOllama(
      "SYSTEM CONTEXT",
      [
        { role: "user", content: "hi" },
        { role: "assistant", content: "hello" },
        { role: "user", content: "How is my bowling?" },
      ],
      { OLLAMA_URL: "http://example.test:1234/", OLLAMA_MODEL: "test-model" },
    );

    expect(reply).toBe("Nice work on your yorkers.");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://example.test:1234/api/chat");
    const body = JSON.parse(init.body);
    expect(body.model).toBe("test-model");
    expect(body.stream).toBe(false);
    expect(body.options.num_ctx).toBeGreaterThan(4096);
    expect(body.messages[0]).toEqual({ role: "system", content: "SYSTEM CONTEXT" });
    expect(body.messages).toHaveLength(4);
  });

  it("reports an unreachable Ollama", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    await expect(callOllama("s", [{ role: "user", content: "q" }], {})).rejects.toThrow(
      "OLLAMA_UNREACHABLE",
    );
  });

  it("reports a model that hasn't been pulled", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));

    await expect(callOllama("s", [{ role: "user", content: "q" }], {})).rejects.toThrow(
      "OLLAMA_MODEL_MISSING",
    );
  });
});
