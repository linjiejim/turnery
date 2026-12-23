// All of the site's chat behind one import(): the panel and the assistant that answers it. Loaded from two
// places (the panel's tab, the bridge), but as one file: what both use, the AI SDK above all, comes with it.
export { WebAssistant } from "./web-assistant"
export { default as WebChat } from "../ui/web-chat"
