import {createRefinementRequest,findRefinementCandidate,validateRefinement} from './refinement.mjs';
import type {ValidatedPlan,Fragment} from './types.ts';
import type {AgentAdapter} from './registry.ts';
export type RefinerInput={sourceText:string;plan:ValidatedPlan;selectedKey:string;instruction:string;preferences:{presentation:string;alignment:string;background:string};revision:number};
export const refinerAdapter:AgentAdapter<RefinerInput,Fragment>={
  buildContext(input) {return {request:createRefinementRequest(input)};},
  selectOutput(event,input) {
    const candidate=findRefinementCandidate(event.data);
    if(!candidate)return undefined;
    const validation=validateRefinement(candidate,input.plan,input.selectedKey);
    if(!validation.ok)throw new Error(`Invalid refinement:\n${validation.errors.join('\n')}`);
    return {done:true,value:validation.value as Fragment};
  }
};
