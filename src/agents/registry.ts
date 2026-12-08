import {invokeAgent, type InvokeAgentOptions, type AgentOutputEvent, type OutputSelection} from '../../lib/ai-hub-sdk.min.js';

/** New agents supply their own context builder and output selector. No SDK changes. */
export interface AgentAdapter<I,O> {
  buildContext(input:I):Record<string,string>;
  selectOutput(event:AgentOutputEvent,input:I):OutputSelection<O>;
}
export type ExecutionOptions = Omit<InvokeAgentOptions<unknown>,'context'|'selectOutput'>;
export function executeAgent<I,O>(adapter:AgentAdapter<I,O>, input:I, options:ExecutionOptions):Promise<O> {
  return invokeAgent<O>({...options, context:adapter.buildContext(input), selectOutput:event=>adapter.selectOutput(event,input)});
}
