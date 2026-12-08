/** Stable, business-independent AI Hub transport interface. */
export type HubEvent = { event: string; data: unknown; time: string };
export type AgentOutputEvent = HubEvent & { source: 'sse' | 'ack' };
export type AgentStatus = 'authenticating' | 'subscribing' | 'invoking';
export type OutputSelection<T> = { done: true; value: T } | undefined;
export interface InvokeAgentOptions<T> {
  portalURL: string;
  agentERC: string;
  context: Record<string, string>;
  /** Return undefined for progress/irrelevant events; return accepted output or throw a contract error. */
  selectOutput: (event: AgentOutputEvent) => OutputSelection<T>;
  signal?: AbortSignal;
  /** Total local execution deadline, including authentication and invocation. Default 120000. */
  timeoutMs?: number;
  handshakeTimeoutMs?: number;
  onStatus?: (status: AgentStatus) => void;
  onEvent?: (event: HubEvent) => void;
}
export declare function invokeAgent<T>(options: InvokeAgentOptions<T>): Promise<T>;
