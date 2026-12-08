import {validatePagePlan} from './page-plan.mjs';

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Strict, fail-closed contract for AI Hub refiner result.
 *  Full-plan outputs are not accepted. The Refiner may propose ONLY one fragment.
 */
export function validateRefinement(raw, originalPlan, selectedKey) {
  const errors=[];
  let candidate=raw;
  if(typeof candidate==='string') {
    try {candidate=JSON.parse(candidate);} catch {return {ok:false,errors:['refinement: expected a JSON object, not Markdown or invalid JSON']};}
  }
  if(!isObject(candidate)) return {ok:false,errors:['refinement: expected an object']};
  if('fragments' in candidate || 'pagePlan' in candidate) return {ok:false,errors:['full Page Plan not allowed']};
  if(!isObject(candidate.fragment)) errors.push('fragment: required fragment object');
  if(typeof candidate.sectionId!=='string') errors.push('sectionId: required string');
  if(errors.length) return {ok:false,errors};
  const original=originalPlan?.fragments?.find(f=>f.key===selectedKey);
  if(!original)return {ok:false,errors:['selected fragment no longer exists in current plan']};
  if(candidate.sectionId!==original.sectionId) errors.push('sectionId: may not change');
  const f=candidate.fragment;
  if(f.key!==original.key) errors.push('fragment.key: may not change');
  if(f.sectionId!==original.sectionId) errors.push('fragment.sectionId: may not change');
  if(f.position!==original.position) errors.push('fragment.position: may not change');
  const updated={...originalPlan,fragments:originalPlan.fragments.map(x=>x.key===selectedKey?f:x)};
  const valid=validatePagePlan(updated);
  if(!valid.ok) errors.push(...valid.errors);
  if(errors.length)return {ok:false,errors};
  const changed=JSON.stringify(f)!==JSON.stringify(original);
  if(!changed) return {ok:false,errors:['Refiner returned an unchanged section']};
  return {ok:true,value:f,plan:updated,errors:[]};
}

/** Identify the known event envelope: {nodeName, data: JSON.stringify({...})}. */
export function findRefinementCandidate(raw, depth=0) {
  if(depth>8 || raw==null)return null;
  if(typeof raw==='string') {
    const s=raw.trim();if(!s.startsWith('{'))return null;
    try{return findRefinementCandidate(JSON.parse(s),depth+1);}catch{return null;}
  }
  if(Array.isArray(raw)) {
    for(const item of raw){const found=findRefinementCandidate(item,depth+1);if(found)return found;}return null;
  }
  if(!isObject(raw))return null;
  if('fragment' in raw && 'sectionId' in raw)return raw;
  for(const key of ['response','refinedSection','refinement','data','payload','result','output','outputs','variables','text']){
    if(key in raw){const found=findRefinementCandidate(raw[key],depth+1);if(found)return found;}
  }
  return null;
}

export function createRefinementRequest({sourceText,plan,selectedKey,instruction,preferences,revision}) {
  const selected=plan.fragments.find(f=>f.key===selectedKey);
  if(!selected)throw new Error('Selected fragment is missing');
  if(!instruction.trim())throw new Error('Enter a refinement instruction');
  return JSON.stringify({
    operation:'REFINE_SECTION_ONLY',revision,sourceText,sectionId:selected.sectionId,
    selectedFragment:selected,currentPagePlan:plan,instruction:instruction.trim(),
    preferences,
    constraints:{preserveFacts:true,preserveMeaningfulSourceContent:true,changeOnlySelectedSection:true,noWrites:true}
  });
}
