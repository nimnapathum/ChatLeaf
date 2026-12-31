import { startSavePage } from "../src/page/save-page";
import { Handover, type Request } from "../src/core/handover";
import { previewThrough, answerPreview } from "../src/panel/run";

/** For any other website. The toolbar window puts this on a page when someone asks for it there, and never before. */
export default defineUnlistedScript(() => {
  document.querySelector("chatleaf-ui")?.remove(); // left by an older version, before an update
  const handover = new Handover();
  const act = startSavePage(previewThrough(handover));
  browser.runtime.onMessage.addListener((message: Request, _sender, reply) => {
    if (message?.type === "status") reply({ state: "page" });
    if (message?.type === "page") {
      reply(true);
      act(message.pick);
    }
    return answerPreview(handover, message, reply);
  });
});
