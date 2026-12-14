// Spread optional host additions so the same fixtures compile with the minimum SDK.
export const capabilities = { capabilities: {
  tools: true, disabledTools: [] as string[], appendSystemPrompt: true, mcpServers: true,
} };
export const toolContext = { notifications: {
  send: async () => ({ status: "suppressed", reason: "focused" } as const),
} };
