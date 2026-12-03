import { generateText } from "ai";
import { describe, expect, it, vi } from "vitest";
import { buildChatAgentModel, getOpenRouterAccess } from "./openrouter";

describe("self-hosted AI provider", () => {
  it("uses OpenAI only when explicitly selected with a key", () => {
    expect(
      getOpenRouterAccess({
        AUTH_MODE: "password",
        AI_PROVIDER: "openai",
        OPENAI_API_KEY: "openai-key",
        OPENAI_MODEL: "gpt-5.2",
        OPENROUTER_API_KEY: "openrouter-key",
      }),
    ).toEqual({ openaiApiKey: "openai-key", modelId: "gpt-5.2" });
    expect(
      getOpenRouterAccess({ AUTH_MODE: "password", AI_PROVIDER: "openai" }),
    ).toBeNull();
    expect(
      getOpenRouterAccess({
        AUTH_MODE: "password",
        OPENROUTER_API_KEY: "openrouter-key",
      }),
    ).toEqual({ apiKey: "openrouter-key", baseURL: undefined });
  });

  it("keeps hosted billing on OpenRouter", () => {
    expect(
      getOpenRouterAccess({
        AUTH_MODE: "hosted",
        AI_PROVIDER: "openai",
        OPENAI_API_KEY: "openai-key",
        OPENROUTER_API_KEY: "openrouter-key",
      }),
    ).toEqual({ apiKey: "openrouter-key", baseURL: undefined });
  });

  it("builds an OpenAI Responses model for self-hosted research", () => {
    const model = buildChatAgentModel(
      { openaiApiKey: "openai-key", modelId: "gpt-5.2" },
      undefined,
      "high",
    );
    expect(model.provider).toBe("openai.responses");
    expect(model.modelId).toBe("gpt-5.2");
  });

  it("sends direct OpenAI requests without storing them", async () => {
    const fetch = vi.fn(
      async (_url: unknown, _options?: { body?: unknown }) => {
        throw new Error("request captured");
      },
    );
    vi.stubGlobal("fetch", fetch);
    try {
      const model = buildChatAgentModel(
        { openaiApiKey: "openai-key" },
        undefined,
        "high",
      );
      await expect(
        generateText({ model, prompt: "test", maxRetries: 0 }),
      ).rejects.toThrow("request captured");

      const [url, options] = fetch.mock.calls[0];
      expect(String(url)).toBe("https://api.openai.com/v1/responses");
      if (typeof options?.body !== "string")
        throw new Error("Expected a JSON request body");
      expect(JSON.parse(options.body)).toMatchObject({
        model: "gpt-5.2",
        store: false,
        reasoning: { effort: "high" },
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
