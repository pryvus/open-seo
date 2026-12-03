import { createOpenAI } from "@ai-sdk/openai";
import { wrapLanguageModel } from "ai";

/** Load only when a self-hosted OpenAI request starts; keep the SDK out of the
 * worker's eager startup graph. */
export function buildOpenAiModel(
  apiKey: string,
  modelId: string,
  reasoningEffort: "max" | "high" | "low",
) {
  const openai = createOpenAI({ apiKey });
  return wrapLanguageModel({
    model: openai(modelId),
    middleware: {
      specificationVersion: "v3",
      transformParams: async ({ params }) => ({
        ...params,
        providerOptions: {
          ...params.providerOptions,
          openai: {
            store: false,
            strictJsonSchema: false,
            reasoningEffort:
              reasoningEffort === "max" ? "high" : reasoningEffort,
          },
        },
      }),
    },
  });
}
