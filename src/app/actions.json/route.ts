import { actionJson, actionPreflight, type ActionsJson } from "@/lib/share/actions";

/**
 * Tells Blink clients that token pages are Actions: a shared /t/{mint} link
 * resolves to /api/actions/token/{mint}. `*` matches one path segment, `**` any number.
 */
const rules: ActionsJson = {
  rules: [
    { pathPattern: "/t/*", apiPath: "/api/actions/token/*" },
    { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
  ],
};

export function GET() {
  return actionJson(rules);
}

export const OPTIONS = actionPreflight;
