import type { KeywordWorkflowParams } from "./params";

/** The bindings, variables and secrets the Worker (and so the workflow) receives. */
export type WorkflowEnv = {
  DATABASE_URL: string;
  BRIGHTDATA_API_KEY: string;
  /** Sent back to us by Bright Data as the Authorization header on every webhook delivery. */
  BRIGHTDATA_WEBHOOK_SECRET: string;
  /** The public address Bright Data posts to, per environment, without a trailing slash. */
  PUBLIC_BASE_URL: string;
  /** Compact evidence per report, kept so a report can be re-analysed without paying for the scrape again. */
  EVIDENCE_BUCKET: R2Bucket;
  KEYWORD_WORKFLOW: Workflow<KeywordWorkflowParams>;
};
