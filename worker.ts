// The Worker entry. It re-uses the fetch handler OpenNext generates and adds the workflow class.
// @ts-expect-error `.open-next/worker.js` is generated at build time and has no types
import { default as handler } from "./.open-next/worker.js";

export { KeywordReportWorkflow } from "./src/workflows/keyword-report";

const worker = {
  fetch: handler.fetch,
} satisfies ExportedHandler;

export default worker;
