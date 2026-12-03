import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { KeyIcon } from "@phosphor-icons/react";
import { Btn, btnClass, Panel } from "@/client/components/optic";
import { QueryError } from "@/client/components/QueryState";
import { useSamAccess } from "@/client/features/sam/useSamAccess";
import { isEveryAppClientAuthMode } from "@/lib/auth-mode";

/**
 * AI visibility setup requires the selected AI provider. A self-hosted install
 * without its key would only fail after research starts, so check first.
 */
export function OpenRouterKeyGate({
  projectId,
  children,
}: {
  projectId: string;
  children: ReactNode;
}) {
  const access = useSamAccess(projectId);
  if (access.status === "ready") return children;
  if (access.status === "checking") return null;
  if (access.status === "error")
    return (
      <QueryError
        error={access.error}
        fallback="Could not check the AI provider API key."
        onRetry={access.onRetry}
        isRetrying={access.isRetrying}
      />
    );
  return (
    <div className="grid min-h-[calc(100dvh-8rem)] place-items-center">
      <Panel as="div" className="o-setup">
        <span className="o-setup-ic o-warn">
          <KeyIcon aria-hidden />
        </span>
        <h2 className="o-setup-heading">Add an AI provider API key</h2>
        <p className="o-setup-lede">
          AI visibility uses your configured AI provider to research your brand
          and suggest the prompts worth tracking. The tracking results, what
          ChatGPT and other AI engines actually answer, come from your
          DataForSEO account.
        </p>
        {isEveryAppClientAuthMode() ? (
          <p className="o-setup-lede">
            An admin sets <code>OPENROUTER_API_KEY</code> on the Every App
            gateway, then confirms here. The{" "}
            <Link to="/help/openrouter-api-key">OpenRouter key guide</Link> has
            the steps.
          </p>
        ) : (
          <p className="o-setup-lede">
            For OpenRouter, set <code>OPENROUTER_API_KEY</code>. To use OpenAI
            directly, set <code>AI_PROVIDER=openai</code> and{" "}
            <code>OPENAI_API_KEY</code>. Restart OpenSEO, then confirm here. The{" "}
            <Link to="/help/openrouter-api-key">OpenRouter key guide</Link> has
            the steps for that option.
          </p>
        )}
        <div className="o-setup-actions mt-5">
          <Btn
            variant="primary"
            size="lg"
            pending={access.isRefetching}
            onClick={access.onRetry}
          >
            Confirm API Key
          </Btn>
          <a
            href="https://openrouter.ai/settings/keys"
            target="_blank"
            rel="noreferrer"
            className={btnClass("secondary", "lg")}
          >
            Open OpenRouter Keys
          </a>
          {!isEveryAppClientAuthMode() ? (
            <a
              href="https://platform.openai.com/api-keys"
              target="_blank"
              rel="noreferrer"
              className={btnClass("secondary", "lg")}
            >
              Open OpenAI API keys
            </a>
          ) : null}
        </div>
      </Panel>
    </div>
  );
}
