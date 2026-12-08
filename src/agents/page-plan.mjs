/** Strict four-fragment Page Plan validation. No server-side writes. */
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const present = s => typeof s === 'string' && s.trim().length > 0;

export function validatePagePlan(value) {
  const errors = [];
  const fail = (path, message) => errors.push(`${path}: ${message}`);
  if (!object(value)) return {ok:false, errors:['pagePlan: expected a JSON object'], value:null};
  if (!present(value.pageName)) fail('pageName','required non-empty string');
  if (!present(value.pagePrefix) || !slug.test(value.pagePrefix)) fail('pagePrefix','required lowercase kebab-case string');
  if (!Array.isArray(value.fragments) || value.fragments.length !== 4) {
    fail('fragments','exactly four fragments required');
  }
  const seenKeys = new Set();
  const seenSections = new Set();
  if (Array.isArray(value.fragments)) value.fragments.forEach((f, i) => {
    const path = `fragments[${i}]`;
    if (!object(f)) {fail(path,'expected an object');return;}
    if (f.position !== i+1) fail(`${path}.position`,`expected ${i+1}`);
    if (!present(f.sectionId) || !slug.test(f.sectionId)) fail(`${path}.sectionId`,'required lowercase kebab-case ID');
    else if (seenSections.has(f.sectionId)) fail(`${path}.sectionId`,'duplicate sectionId');
    else seenSections.add(f.sectionId);
    for (const key of ['name','purpose']) if (!present(f[key])) fail(`${path}.${key}`,'required non-empty string');
    if (!present(f.key) || !slug.test(f.key)) fail(`${path}.key`,'required lowercase kebab-case key');
    else {
      if (present(value.pagePrefix) && !f.key.startsWith(`${value.pagePrefix}-`)) fail(`${path}.key`,'must begin with pagePrefix followed by a hyphen');
      if (seenKeys.has(f.key)) fail(`${path}.key`,'duplicate key');
      seenKeys.add(f.key);
    }
    const c = f.content;
    if (!object(c)) fail(`${path}.content`,'expected object');
    else {
      for (const key of ['heading','subheading']) if (c[key] !== null && typeof c[key] !== 'string') fail(`${path}.content.${key}`,'expected string or null');
      if (!Array.isArray(c.paragraphs) || !c.paragraphs.every(p => typeof p === 'string')) fail(`${path}.content.paragraphs`,'expected array of strings');
      // Items are intentionally allowed as strings OR structured JSON objects, as the existing prompt does not define their inner shape.
      if (!Array.isArray(c.items) || !c.items.every(item => typeof item === 'string' || object(item))) fail(`${path}.content.items`,'expected array of strings or objects');
      if (c.callToAction !== null) {
        const cta = c.callToAction;
        if (!object(cta)) fail(`${path}.content.callToAction`,'expected null or object');
        else {
          if (!present(cta.label)) fail(`${path}.content.callToAction.label`,'required non-empty string');
          if (cta.url !== null && typeof cta.url !== 'string') fail(`${path}.content.callToAction.url`,'expected string or null');
          if (typeof cta.url === 'string' && (/^(#|javascript:|\/\/)/i.test(cta.url.trim()) || /example\.com/i.test(cta.url))) fail(`${path}.content.callToAction.url`,'placeholder or unsafe URL is not allowed');
        }
      }
    }
    const si=f.styleIntent;
    if (!object(si)) fail(`${path}.styleIntent`,'expected object');
    else for (const key of ['presentation','alignment','background','spacing']) if (!present(si[key])) fail(`${path}.styleIntent.${key}`,'required non-empty string');
  });
  return {ok:errors.length===0,errors,value:errors.length===0?value:null};
}

export function parseAndValidatePagePlan(raw) {
  let value = raw;
  if (typeof raw === 'string') {
    try {value=JSON.parse(raw);} catch {return {ok:false,errors:['pagePlan: invalid RFC 8259 JSON (or unexpected Markdown/code fence)'],value:null};}
  }
  return validatePagePlan(value);
}

/** AI Hub currently emits {nodeName, data:"{\\"pageName\\":...}"}. */
export function findPagePlanCandidate(raw, depth=0) {
  if (depth > 7 || raw == null) return null;
  if (typeof raw === 'string') {
    const text=raw.trim();
    if (!text.startsWith('{')) return null;
    try {return findPagePlanCandidate(JSON.parse(text),depth+1);} catch {return null;}
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {const c=findPagePlanCandidate(item,depth+1);if(c) return c;}
    return null;
  }
  if (!object(raw)) return null;
  if ('fragments' in raw && ('pageName' in raw || 'pagePrefix' in raw)) return raw;
  for(const key of ['pagePlan','response','data','payload','result','output','outputs','variables','text']) {
    if (key in raw) {const c=findPagePlanCandidate(raw[key],depth+1);if(c)return c;}
  }
  return null;
}
