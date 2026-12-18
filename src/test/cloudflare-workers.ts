// Stand-in for the "cloudflare:workers" module, which only exists inside the Workers runtime.
// Lets unit tests construct workflow classes in Node.
export class WorkflowEntrypoint<Env = unknown, Params = unknown> {
  constructor(
    public ctx: unknown,
    public env: Env,
  ) {}
  // Marks the generic as used so the stub matches the real class's shape.
  declare readonly __params?: Params;
}

export type WorkflowEvent<T> = { payload: Readonly<T>; timestamp: Date; instanceId: string };
export type WorkflowStep = unknown;
