import type { KeywordWorkflowParams } from "./params";

/** The bindings and secrets the Worker (and so the workflow) receives. */
export type WorkflowEnv = {
  DATABASE_URL: string;
  KEYWORD_WORKFLOW: Workflow<KeywordWorkflowParams>;
};
