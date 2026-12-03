import { ConfigurationError, createGatewayFetch } from "@every-app/sdk/server";
import {
  createOpenRouter,
  type LanguageModelV3,
} from "@openrouter/ai-sdk-provider";
import { isEveryAppAuthMode, isHostedAuthMode } from "@/lib/auth-mode";
import { gatewayCallFor } from "@/server/lib/gateway-attribution";
import { getEnvValueSync, getWorkersEnv } from "@/server/lib/runtime-env";

/**
 * AI access: self-hosted deployments can use OpenRouter or direct OpenAI.
 * Every App uses its gateway's OpenRouter proxy, whose host is a placeholder
 * the binding never resolves.
 */
export type OpenRouterAccess =
  | { apiKey: string; baseURL?: string }
  | { gatewayFetch: typeof fetch }
  | { openaiApiKey: string; modelId?: string };

const GATEWAY_BASE_URL =
  "https://every-app-gateway.invalid/api/ai/openrouter/api/v1";

function isBehindEveryAppGateway(env: object): boolean {
  return isEveryAppAuthMode(getEnvValueSync(env, "AUTH_MODE"));
}

/** The gateway's AI proxy fetch (whose call it is: gateway-attribution.ts). */
function gatewayOpenRouterFetch(env: object): typeof fetch {
  return createGatewayFetch({
    env,
    for: gatewayCallFor(),
  });
}

/**
 * This deployment's configured AI access, or null without a key. Sync for
 * SAM's Durable Object and the setup gate.
 */
export function getOpenRouterAccess(env: object): OpenRouterAccess | null {
  if (isBehindEveryAppGateway(env)) {
    try {
      return { gatewayFetch: gatewayOpenRouterFetch(env) };
    } catch (error) {
      // No gateway binding (and no local key in dev). A call that says
      // nobody's (AttributionError) is a bug, so it is thrown.
      if (error instanceof ConfigurationError) return null;
      throw error;
    }
  }
  if (
    !isHostedAuthMode(getEnvValueSync(env, "AUTH_MODE")) &&
    getEnvValueSync(env, "AI_PROVIDER") === "openai"
  ) {
    const openaiApiKey = getEnvValueSync(env, "OPENAI_API_KEY");
    return openaiApiKey
      ? { openaiApiKey, modelId: getEnvValueSync(env, "OPENAI_MODEL") }
      : null;
  }
  const apiKey = getEnvValueSync(env, "OPENROUTER_API_KEY");
  // Any OpenAI-compatible endpoint that speaks OpenRouter's chat API; unset
  // means OpenRouter itself.
  const baseURL = getEnvValueSync(env, "OPENROUTER_BASE_URL");
  return apiKey ? { apiKey, baseURL } : null;
}

/** SAM's model, from its Durable Object env. Sync: Think's getModel() is. */
export function buildSamChatModel(
  env: object,
  reasoningEffort: "max" | "low",
): LanguageModelV3 {
  const access = getOpenRouterAccess(env);
  if (!access) {
    throw new Error(
      getEnvValueSync(env, "AI_PROVIDER") === "openai"
        ? "OPENAI_API_KEY is required for the SAM agent"
        : "OPENROUTER_API_KEY is required for the SAM agent",
    );
  }
  return buildChatAgentModel(
    access,
    getEnvValueSync(env, "OPENROUTER_MODEL"),
    reasoningEffort,
  );
}

/** For server code: the selected provider access or its missing-key error. */
export async function requireOpenRouterAccess(): Promise<OpenRouterAccess> {
  const env = (await getWorkersEnv()) ?? {};
  const access = getOpenRouterAccess(env);
  if (!access) {
    throw new Error(
      `Missing required environment variable: ${getEnvValueSync(env, "AI_PROVIDER") === "openai" ? "OPENAI_API_KEY" : "OPENROUTER_API_KEY"}`,
    );
  }
  return access;
}

// OpenRouter model slug used for the SAM in-app chat agent. Override with
// OPENROUTER_MODEL to swap models without a code change.
const DEFAULT_CHAT_AGENT_MODEL = "openai/gpt-5.6-luna";

/**
 * Returns an AI SDK LanguageModel. OpenRouter usage accounting provides the
 * real USD cost for hosted billing. Self-hosted OpenAI calls use their own API
 * account; OpenSEO does not meter that account's spend.
 *
 * Default model: GPT-5.6 Luna at `reasoning.effort: "max"` — "max" is valid at
 * the OpenRouter API for GPT-5.x but missing from the SDK's effort union, so
 * the reasoning config rides in `extraBody`. Reasoning tokens stream on the
 * separate reasoning channel and are billed as output tokens, which the usage
 * accounting above captures.
 *
 * Sync on purpose: Think's `getModel()` hook is sync and runs on every turn,
 * so the SAM agent reads its access/model from its DO env and builds here.
 */
export function buildChatAgentModel(
  access: OpenRouterAccess,
  modelId?: string,
  reasoningEffort: "max" | "high" | "low" = "max",
): LanguageModelV3 {
  if ("openaiApiKey" in access) {
    const openaiModelId = access.modelId ?? "gpt-5.2";
    let loaded: Promise<LanguageModelV3> | undefined;
    const model = () =>
      (loaded ??= import("./openai-model").then(({ buildOpenAiModel }) =>
        buildOpenAiModel(access.openaiApiKey, openaiModelId, reasoningEffort),
      ));
    return {
      specificationVersion: "v3",
      provider: "openai.responses",
      modelId: openaiModelId,
      supportedUrls: {},
      doGenerate: async (options) => (await model()).doGenerate(options),
      doStream: async (options) => (await model()).doStream(options),
    };
  }
  const model = modelId ?? DEFAULT_CHAT_AGENT_MODEL;
  const openrouter =
    "apiKey" in access
      ? createOpenRouter({ apiKey: access.apiKey, baseURL: access.baseURL })
      : createOpenRouter({
          apiKey: "gateway-managed",
          baseURL: GATEWAY_BASE_URL,
          fetch: access.gatewayFetch,
        });
  return openrouter(model, {
    usage: { include: true },
    extraBody: { reasoning: { effort: reasoningEffort } },
  });
}
