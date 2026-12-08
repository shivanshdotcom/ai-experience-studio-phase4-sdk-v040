export type Project = {projectId:string; revision:number; currentStep:'design'; siteExternalReferenceCode:string; source:{type:'pasted-text';text:string}; pageSpec:{pageName:string;pageType:'contentPage';status:'draft';sections:unknown[]}; userDecisions:{allowPublication:false};};
export const initialProject:Project={projectId:crypto.randomUUID(),revision:0,currentStep:'design',siteExternalReferenceCode:'',source:{type:'pasted-text',text:''},pageSpec:{pageName:'New page',pageType:'contentPage',status:'draft',sections:[]},userDecisions:{allowPublication:false}};
export function buildAgentContext(project:Project) {
  return {projectId:project.projectId,revision:String(project.revision),currentStep:project.currentStep,siteExternalReferenceCode:project.siteExternalReferenceCode,sourceContext:JSON.stringify(project.source),pageSpec:JSON.stringify(project.pageSpec),userDecisions:JSON.stringify(project.userDecisions)};
}
export function decodeProposal(raw:string):unknown {
  const cleaned=raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
  try{return JSON.parse(cleaned);}catch{return {response:raw,unstructured:true};}
}
