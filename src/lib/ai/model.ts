import { google } from "@ai-sdk/google";
import { simulateReadableStream, type LanguageModel } from "ai";
import { isMockAIEnabled } from "@/lib/env-guards";

const MOCK_USAGE = {
  inputTokens: 12,
  outputTokens: 28,
  totalTokens: 40,
};

function createMockChatModel(): LanguageModel {
  return {
    specificationVersion: "v2",
    provider: "tchat-mock",
    modelId: "tchat-local-preview",
    supportedUrls: {},
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: "mock-1" },
          {
            type: "text-delta",
            id: "mock-1",
            delta:
              "Here is a deterministic local preview response from **TChat**.\n\n",
          },
          {
            type: "text-delta",
            id: "mock-1",
            delta: "```ts\nexport const status = 'ready';\n```\n",
          },
          { type: "text-end", id: "mock-1" },
          {
            type: "finish",
            finishReason: "stop",
            usage: MOCK_USAGE,
          },
        ],
        chunkDelayInMs: 5,
      }),
    }),
    doGenerate: async () => ({
      content: [
        {
          type: "text",
          text: "Local Preview Conversation",
        },
      ],
      finishReason: "stop",
      usage: MOCK_USAGE,
      warnings: [],
    }),
  };
}

export function getChatModel(): LanguageModel {
  if (isMockAIEnabled()) {
    return createMockChatModel();
  }
  return google("gemini-3.5-flash-lite");
}
