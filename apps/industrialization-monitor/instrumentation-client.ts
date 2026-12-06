import { initBotId } from "botid/client/core";

// Vercel BotID: invisible bot check on the submission server action. Server actions POST to the
// page they run on: /submit (new site, news tip) and the map pages (correction dialog).
// The server side is checkBotId() in app/submit/actions.ts.
initBotId({
  protect: [
    { path: "/submit", method: "POST" },
    { path: "/", method: "POST" },
    { path: "/embed", method: "POST" },
  ],
});
