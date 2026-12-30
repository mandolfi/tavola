// The models on offer, shared by the settings screen and the server. USD per million tokens.
export const MODEL_CHOICES = [
  { id: "claude-sonnet-5-6", gateway: "anthropic/claude-sonnet-5.6", label: "Sonnet 5.6", note: "ai.balanced", inUsd: 2, outUsd: 10 },
  { id: "claude-haiku-5-5", gateway: "anthropic/claude-haiku-5.5", label: "Haiku 5.5", note: "ai.cheap", inUsd: 0.1, outUsd: 0.5 },
  { id: "claude-opus-5-6", gateway: "anthropic/claude-opus-5.6", label: "Opus 5.6", note: "ai.precise", inUsd: 4, outUsd: 20 },
] as const;
