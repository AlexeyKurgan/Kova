export const DEFAULT_API_MODELS: Record<string, string> = {
  google: "gemini-2.5-flash",
  openai: "gpt-4o-mini",
  anthropic: "claude-sonnet-4-5",
  deepseek: "deepseek-chat",
  openrouter: "openai/gpt-4o-mini",
  xai: "grok-3-mini",
  zai: "glm-4.5",
  mistral: "mistral-large-latest",
};

export const PROVIDER_KEY_URLS: Record<string, string> = {
  google: "https://aistudio.google.com/apikey",
  openai: "https://platform.openai.com/api-keys",
  anthropic: "https://console.anthropic.com/settings/keys",
  openrouter: "https://openrouter.ai/keys",
  deepseek: "https://platform.deepseek.com/api_keys",
  xai: "https://console.x.ai",
  zai: "https://open.bigmodel.cn/usercenter/apikeys",
  mistral: "https://console.mistral.ai/api-keys",
};
