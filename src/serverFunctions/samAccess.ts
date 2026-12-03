import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getOpenRouterAccess } from "@/server/lib/openrouter";
import {
  getEnvValueSync,
  getWorkersEnv,
  isHostedServerAuthMode,
} from "@/server/lib/runtime-env";
import { requireProjectContext } from "@/serverFunctions/middleware";

const projectScopedSchema = z.object({ projectId: z.string().min(1) });

type SamAccessStatus = {
  enabled: boolean;
  errorMessage: string | null;
};

// Gates the in-app AI agent (SAM) on an OpenRouter key being configured, the
// same way backlinks/AI-search gate on their DataForSEO subscriptions. Hosted
// deployments always have the key provisioned, so only self-hosted is checked.
export const getSamAccessSetupStatus = createServerFn({ method: "GET" })
  .middleware(requireProjectContext)
  .validator(projectScopedSchema)
  .handler(async (): Promise<SamAccessStatus> => {
    if (await isHostedServerAuthMode()) {
      return { enabled: true, errorMessage: null };
    }

    // Behind an Every App gateway this is the gateway's binding; the gateway
    // answers 503 until an admin sets its OPENROUTER_API_KEY.
    const env = (await getWorkersEnv()) ?? {};
    const enabled = Boolean(getOpenRouterAccess(env));
    return {
      enabled,
      errorMessage: enabled
        ? null
        : getEnvValueSync(env, "AI_PROVIDER") === "openai"
          ? "OPENAI_API_KEY is not set for this deployment. Add it to the environment, restart OpenSEO, then confirm here."
          : "OPENROUTER_API_KEY is not set for this deployment. Add it to the environment, restart OpenSEO, then confirm here.",
    };
  });
