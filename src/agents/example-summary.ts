import type {AgentAdapter} from './registry.ts';
/** Example third agent. Not automatically invoked or registered in the UI. */
export const summaryAdapter:AgentAdapter<{text:string},string>={
  buildContext:({text})=>({request:text}),
  selectOutput(event) {
    // Use a dedicated final-output node label. Do not mistake progress or acknowledgements for output.
    const payload=event.data as {nodeName?:string;data?:unknown}|null;
    if(event.source!=='sse'||!payload||payload.nodeName!=='summarize-final')return undefined;
    if(typeof payload.data!=='string'||!payload.data.trim())throw new Error('Expected a nonempty text summary');
    return {done:true,value:payload.data};
  }
};
