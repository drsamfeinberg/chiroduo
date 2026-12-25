export const DEFAULT_GROK_WEBHOOK_URL =
  "https://api2.cursor.sh/automations/webhook/5c0506e2-42aa-5696-aee4-0b996d20338d";

export const RELAY_SECRETS_ERROR = "Relay secrets not configured";

export type RelayConfigStatus = {
  dialpadSecret: boolean;
  grokBearerToken: boolean;
};

function readEnv(name: string): string {
  return process.env[name]?.trim() ?? "";
}

export function getRelayConfigStatus(): RelayConfigStatus {
  return {
    dialpadSecret: readEnv("DIALPAD_WEBHOOK_SECRET") !== "",
    grokBearerToken: readEnv("GROK_WEBHOOK_BEARER_TOKEN") !== "",
  };
}

export function relaySecretsConfigured(): boolean {
  const status = getRelayConfigStatus();
  return status.dialpadSecret && status.grokBearerToken;
}

export function getDialpadWebhookSecret(): string {
  return readEnv("DIALPAD_WEBHOOK_SECRET");
}

export function getGrokBearerToken(): string {
  return readEnv("GROK_WEBHOOK_BEARER_TOKEN");
}

export function getGrokWebhookUrl(): string {
  return readEnv("GROK_WEBHOOK_URL") || DEFAULT_GROK_WEBHOOK_URL;
}
