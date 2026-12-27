import type { ChatMessage } from "../components/MessageBubble.tsx";
import { translate } from "../i18n.ts";
import type { LanguageCode, ServiceItem } from "../services/api.ts";

/**
 * Returns the message in the current language. Fixed texts and verified-dataset
 * guidance follow the language; AI replies and the user's words stay as they were.
 */
export function displayMessage(
  message: ChatMessage,
  language: LanguageCode,
  services: ServiceItem[]
): ChatMessage {
  const service = services.find((s) => s.id === message.intent);
  const shown = { ...message, intentLabel: service?.name };
  if (message.textKey) shown.text = translate(language, message.textKey);
  if (service && message.fromDataset) {
    if (message.guidance && service.guidance) shown.guidance = service.guidance;
    if (message.introOnly && service.intro) shown.text = service.intro;
  }
  return shown;
}
