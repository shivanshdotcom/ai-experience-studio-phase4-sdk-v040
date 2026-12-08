import {findPagePlanCandidate,validatePagePlan} from './page-plan.mjs';
import type {ValidatedPlan} from './types.ts';
import type {AgentAdapter} from './registry.ts';
export type AnalyzerInput={sourceText:string; metadata:Record<string,string>};
export const analyzerAdapter:AgentAdapter<AnalyzerInput,ValidatedPlan>={
  buildContext({sourceText,metadata}) {
    const {sourceContext,...rest}=metadata;
    return {...rest,request:sourceText};
  },
  selectOutput(event) {
    const candidate=findPagePlanCandidate(event.data);
    if(!candidate)return undefined;
    const validation=validatePagePlan(candidate);
    if(!validation.ok)throw new Error(`Invalid Page Plan:\n${validation.errors.join('\n')}`);
    return {done:true,value:validation.value as ValidatedPlan};
  }
};
