import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import type {HubEvent} from '../lib/ai-hub-sdk.min.js';
import type {ValidatedPlan} from './agents/types';
import {executeAgent} from './agents/registry';
import {analyzerAdapter} from './agents/analyzer';
import {refinerAdapter} from './agents/refiner';
import {buildAgentContext,initialProject,type Project} from './context/project';
import './styles.css';

type AnalysisStatus='idle'|'authenticating'|'subscribing'|'analyzing'|'output_received'|'failed'|'cancelled';
const defaultAgentERC='';
type Fragment = ValidatedPlan['fragments'][number];
type Snapshot={plan:ValidatedPlan;approved:string[];note:string};
type RefineState='idle'|'authenticating'|'subscribing'|'refining'|'proposal_ready'|'failed'|'cancelled';
const descriptions:Record<AnalysisStatus,string>={
  idle:'Ready for analysis',authenticating:'Authenticating with DXP',
  subscribing:'Connecting to AI Hub event stream',analyzing:'Analyzer running; awaiting Page Plan',
  output_received:'Valid four-fragment Page Plan received. SSE stream closed.',
  failed:'Analysis failed',cancelled:'Analysis cancelled'
};
const sum=(plan:ValidatedPlan)=>plan.fragments.length;

function App(){
  const [portalURL,setPortalURL]=useState(window.location.origin);
  const [agentERC,setAgentERC]=useState(defaultAgentERC);
  const [project,setProject]=useState<Project>(initialProject);
  const [status,setStatus]=useState<AnalysisStatus>('idle');
  const [error,setError]=useState('');
  const [plan,setPlan]=useState<ValidatedPlan|null>(null);
  const [events,setEvents]=useState<HubEvent[]>([]);
  const [selected,setSelected]=useState(0);
  const [approved,setApproved]=useState<string[]>([]);
  const [debug,setDebug]=useState(false);
  const [refinerERC,setRefinerERC]=useState('');
  const [instruction,setInstruction]=useState('');
  const [presentation,setPresentation]=useState('keep');
  const [alignment,setAlignment]=useState('keep');
  const [background,setBackground]=useState('keep');
  const [refineStatus,setRefineStatus]=useState<RefineState>('idle');
  const [refineError,setRefineError]=useState('');
  const [proposed,setProposed]=useState<Fragment|null>(null);
  const [proposalBaseline,setProposalBaseline]=useState('');
  const [history,setHistory]=useState<Snapshot[]>([]);
  const refineAbort=useRef<AbortController|null>(null);
  const refineRun=useRef(0);
  const requestCtl=useRef<AbortController|null>(null);
  const activeRun=useRef(0);
  useEffect(()=>()=>{activeRun.current++;requestCtl.current?.abort();refineRun.current++;refineAbort.current?.abort();},[]);
  const resetRefinement=()=>{refineRun.current++;refineAbort.current?.abort();refineAbort.current=null;setProposed(null);setProposalBaseline('');setRefineStatus('idle');setRefineError('');setHistory([]);setInstruction('');};
  const resetReview=()=>{resetRefinement();setPlan(null);setApproved([]);setSelected(0);setEvents([]);setStatus('idle');setError('');};
  const setSource=(text:string)=>{
    requestCtl.current?.abort();activeRun.current++;
    setProject(p=>({...p,revision:p.revision+1,source:{...p.source,text}}));
    resetReview();
  };
  const run=async()=>{
    const source=project.source.text.trim();
    if(!source||!portalURL.trim()||!agentERC.trim()||!project.siteExternalReferenceCode.trim())return;
    requestCtl.current?.abort();
    const ctl=new AbortController();requestCtl.current=ctl;
    const runId=++activeRun.current;
    resetRefinement();setEvents([]);setPlan(null);setSelected(0);setApproved([]);setError('');
    try {
      const result=await executeAgent(analyzerAdapter,{sourceText:source,metadata:buildAgentContext(project)},{
        portalURL,agentERC:agentERC.trim(),signal:ctl.signal,
        onStatus:s=>{if(activeRun.current===runId)setStatus(s==='invoking'?'analyzing':s);},
        onEvent:e=>{if(activeRun.current===runId)setEvents(p=>[...p.slice(-99),e]);}
      });
      if(activeRun.current!==runId)return;
      setPlan(result);setStatus('output_received');
    } catch(err) {
      if(activeRun.current!==runId)return;
      if(ctl.signal.aborted){setStatus('cancelled');}
      else{setStatus('failed');setError(err instanceof Error?err.message:String(err));}
    } finally {
      if(requestCtl.current===ctl)requestCtl.current=null;
    }
  };
  const stop=()=>{
    activeRun.current++;
    requestCtl.current?.abort();requestCtl.current=null;
    if(status==='analyzing'||status==='authenticating'||status==='subscribing')setStatus('cancelled');
  };
  const busy=['authenticating','subscribing','analyzing'].includes(status);
  const fragment=plan?.fragments[selected];
  const setSection=(index:number)=>{refineRun.current++;refineAbort.current?.abort();refineAbort.current=null;setSelected(index);setProposed(null);setProposalBaseline('');setRefineStatus('idle');setRefineError('');};
  const proposeRefinement=async()=>{
    if(!plan||!fragment||!refinerERC.trim()||!instruction.trim())return;
    refineAbort.current?.abort();
    const ctl=new AbortController();refineAbort.current=ctl;
    const runId=++refineRun.current;
    setProposed(null);setRefineError('');
    const baseline=JSON.stringify({plan,selectedKey:fragment.key,source:project.source.text});
    setProposalBaseline(baseline);
    try {
      const replacement=await executeAgent(refinerAdapter,{sourceText:project.source.text,plan,selectedKey:fragment.key,instruction,
        preferences:{presentation,alignment,background},revision:project.revision},{
        portalURL,agentERC:refinerERC.trim(),signal:ctl.signal,
        onStatus:s=>{if(refineRun.current===runId)setRefineStatus(s==='invoking'?'refining':s);},
        onEvent:e=>{if(refineRun.current===runId)setEvents(p=>[...p.slice(-99),{...e,event:`Refiner · ${e.event}`}]);}
      });
      if(refineRun.current!==runId)return;
      setProposed(replacement);setRefineStatus('proposal_ready');
    } catch(err) {
      if(refineRun.current!==runId)return;
      if(ctl.signal.aborted)setRefineStatus('cancelled');
      else{setRefineStatus('failed');setRefineError(err instanceof Error?err.message:String(err));}
    } finally {if(refineAbort.current===ctl)refineAbort.current=null;}
  };
  const applyProposal=()=>{
    if(!plan||!fragment||!proposed||proposalBaseline!==JSON.stringify({plan,selectedKey:fragment.key,source:project.source.text})){
      setRefineError('Page or selected section changed. Generate a new proposal.');return;
    }
    setHistory(h=>[...h.slice(-19),{plan:structuredClone(plan),approved:[...approved],note:instruction.trim()}]);
    setPlan({...plan,fragments:plan.fragments.map(f=>f.key===fragment.key?proposed:f)});
    setApproved(a=>a.filter(k=>k!==fragment.key));
    setProject(p=>({...p,revision:p.revision+1}));
    setProposed(null);setRefineStatus('idle');setRefineError('');setProposalBaseline('');
  };
  const undo=()=>{
    if(!history.length)return;
    refineRun.current++;refineAbort.current?.abort();refineAbort.current=null;
    const prior=history[history.length-1];
    setPlan(prior.plan);setApproved(prior.approved);setHistory(h=>h.slice(0,-1));
    setProject(p=>({...p,revision:p.revision+1}));
    setProposed(null);setRefineStatus('idle');setRefineError('');setProposalBaseline('');
  };
  const allApproved=!!plan&&approved.length===sum(plan);
  return <div className="studio-v2 studio-v3">
    <header className="studio-head"><div><span className="eyebrow">LIFERAY AI HUB · PHASE 3</span><h1>AI Experience Studio</h1><p>Analyze · Review · Refine selected sections · Approve</p></div><span className="read-only">Analysis only · No DXP writes</span></header>
    <nav className="steps" aria-label="Workflow stages"><span className="step active">1 · Source</span><span className={`step ${plan?'active':''}`}>2 · Analyze</span><span className={`step ${plan?'active':''}`}>3 · Review blueprint</span><span className={`step ${plan?'active':''}`}>4 · Refine</span><span className="step muted">5 · Generate (future)</span></nav>
    <div className="layout">
      <section className="panel control-panel">
        <h2>Source content</h2><p className="hint">Paste text from an authorized third-party website. Source text is passed as the Analyzer agent’s <code>request</code>.</p>
        <label>Website / page content<textarea rows={12} value={project.source.text} onChange={e=>setSource(e.target.value)} placeholder="Paste website headings, paragraphs, features, links and calls to action..." /></label>
        <details className="config-details" open><summary>Connection settings</summary>
          <label>DXP portal URL<input value={portalURL} disabled={busy||['authenticating','subscribing','refining'].includes(refineStatus)} onChange={e=>{setPortalURL(e.target.value);resetReview();}}/></label>
          <label>Analyzer agent ERC<input value={agentERC} disabled={busy||['authenticating','subscribing','refining'].includes(refineStatus)} onChange={e=>{setAgentERC(e.target.value);resetReview();}}/></label><label>Refiner agent ERC (new analysis-only agent)<input value={refinerERC} disabled={busy||['authenticating','subscribing','refining'].includes(refineStatus)} onChange={e=>{setRefinerERC(e.target.value);setProposed(null);setProposalBaseline('');setRefineStatus('idle');setRefineError('');}} placeholder="Enter ERC after creating Refiner in AI Hub" /></label>
          <label>Site ERC<input value={project.siteExternalReferenceCode} disabled={busy||['authenticating','subscribing','refining'].includes(refineStatus)} onChange={e=>{setProject(p=>({...p,siteExternalReferenceCode:e.target.value}));resetReview();}}/></label>
          <p className="hint">Analyzer and Refiner are separate agents. Configure both using the setup guides.</p>
        </details>
        <div className="actions"><button type="button" disabled={busy||!portalURL.trim()||!agentERC.trim()||!project.siteExternalReferenceCode.trim()||!project.source.text.trim()} onClick={run}>{busy?'Analyzing…':plan?'Re-analyze content':'Analyze with AI Hub'}</button><button type="button" className="secondary" disabled={!busy} onClick={stop}>Cancel analysis</button></div>
        <div className={`state ${status}`} role="status" aria-live="polite"><span className="state-dot"/><div><strong>{descriptions[status]}</strong>{status==='output_received'&&<small>Output received and validated. This confirms a usable plan, not an independent server-side completion event.</small>}</div></div>
        {!!error&&<div className="error" role="alert"><strong>Validation / execution error</strong><pre>{error}</pre></div>}
        <div className="source-meta"><span>Project: {project.projectId.slice(0,8)}…</span><span>Revision: {project.revision}</span></div>
      </section>
      <section className="panel blueprint-panel">
        <div className="panel-heading"><div><h2>Page Blueprint</h2><p className="hint">Review AI-proposed sections before generating any Liferay fragments.</p></div>{plan&&<span className="count-pill">{sum(plan)} validated fragments</span>}</div>
        {!plan?<div className="empty"><div className="empty-icon">▤</div><h3>Your page blueprint will appear here</h3><p>Provide source content and run the Analyzer. Its four proposed fragments will be validated and displayed for review.</p></div>:<>
          <div className="plan-heading"><div><span className="eyebrow">PAGE PLAN</span><h3>{plan.pageName}</h3><p>Key prefix: <code>{plan.pagePrefix}</code></p></div><span className={`approval-total ${allApproved?'approved':''}`}>{approved.length} / {sum(plan)} approved</span></div>
          <div className="section-cards" aria-label="Planned sections">{plan.fragments.map((f,i)=><button type="button" key={f.key} className={`section-card ${selected===i?'selected':''}`} onClick={()=>setSection(i)} aria-pressed={selected===i}>
            <span className="card-top"><span className="position">{f.position.toString().padStart(2,'0')}</span><span className={`review-mark ${approved.includes(f.key)?'yes':''}`}>{approved.includes(f.key)?'✓ Approved':'Needs review'}</span></span><strong>{f.name}</strong><span className="section-desc">{f.purpose}</span><small>{f.sectionId}</small>
          </button>)}</div>
          {fragment&&<div className="fragment-detail" key={fragment.key}><div className="detail-head"><div><span className="eyebrow">SECTION {fragment.position}</span><h3>{fragment.name}</h3></div><button type="button" className={approved.includes(fragment.key)?'secondary':'approve'} onClick={()=>setApproved(p=>p.includes(fragment.key)?p.filter(k=>k!==fragment.key):[...p,fragment.key])}>{approved.includes(fragment.key)?'Revoke approval':'Approve section'}</button></div>
            <p className="detail-purpose">{fragment.purpose}</p>
            <div className="content-preview">{fragment.content.heading&&<h4>{fragment.content.heading}</h4>}{fragment.content.subheading&&<h5>{fragment.content.subheading}</h5>}{fragment.content.paragraphs.map((p,i)=><p key={i}>{p}</p>)}{fragment.content.items.length>0&&<ul>{fragment.content.items.map((item,i)=><li key={i}>{typeof item==='string'?item:JSON.stringify(item)}</li>)}</ul>}{fragment.content.callToAction&&<div className="cta-label">CTA: {fragment.content.callToAction.label}{fragment.content.callToAction.url?' (URL supplied)':' (no URL supplied)'}</div>}{!fragment.content.heading&&!fragment.content.subheading&&!fragment.content.paragraphs.length&&!fragment.content.items.length&&!fragment.content.callToAction&&<p className="hint">No content supplied for this section.</p>}</div>
            <div className="style-tags"><span>Presentation: {fragment.styleIntent.presentation}</span><span>Alignment: {fragment.styleIntent.alignment}</span><span>Background: {fragment.styleIntent.background}</span><span>Spacing: {fragment.styleIntent.spacing}</span></div>
            <p className="hint detail-key">Fragment key: <code>{fragment.key}</code></p>
          </div>}
          <div className="refinement-panel" aria-label="Contextual section refinement">
            <div className="panel-heading"><div><span className="eyebrow">PHASE 3 · AI REFINEMENT</span><h3>Refine selected section</h3><p className="hint">Only the selected section is proposed for replacement. No changes are applied automatically.</p></div><button type="button" className="secondary small" disabled={!history.length} onClick={undo}>Undo last applied change ({history.length})</button></div>
            <label>Instructions for {fragment?.name}<textarea rows={3} value={instruction} onChange={e=>setInstruction(e.target.value)} placeholder="Example: Present the existing benefits in three cards, preserving every source fact and paragraph." /></label>
            <div className="refinement-controls">
              <label>Presentation<select value={presentation} onChange={e=>setPresentation(e.target.value)}><option value="keep">Keep existing</option><option value="cards">Cards</option><option value="split">Split</option><option value="editorial">Editorial</option></select></label>
              <label>Alignment<select value={alignment} onChange={e=>setAlignment(e.target.value)}><option value="keep">Keep existing</option><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
              <label>Background<select value={background} onChange={e=>setBackground(e.target.value)}><option value="keep">Keep existing</option><option value="light">Light</option><option value="neutral">Neutral</option><option value="dark">Dark</option></select></label>
            </div>
            {!refinerERC.trim()&&<div className="notice">Create and activate the read-only Refiner agent using the included setup guide, then enter its ERC in Connection settings.</div>}
            <div className="actions"><button type="button" disabled={!refinerERC.trim()||!fragment||!instruction.trim()||['authenticating','subscribing','refining'].includes(refineStatus)} onClick={proposeRefinement}>Propose change with AI Hub</button><button type="button" className="secondary" disabled={!['authenticating','subscribing','refining'].includes(refineStatus)} onClick={()=>{refineRun.current++;refineAbort.current?.abort();refineAbort.current=null;setRefineStatus('cancelled');}}>Cancel refinement</button></div>
            <p className="hint" role="status">Refinement status: <strong>{refineStatus.replace(/_/g,' ')}</strong></p>
            {refineError&&<div className="error" role="alert"><strong>Refinement error</strong><pre>{refineError}</pre></div>}
            {proposed&&fragment&&<div className="comparison"><h4>Before / after — review before applying</h4><div className="comparison-grid"><div><strong>Current section</strong><pre>{JSON.stringify({name:fragment.name,content:fragment.content,styleIntent:fragment.styleIntent},null,2)}</pre></div><div><strong>Proposed section</strong><pre>{JSON.stringify({name:proposed.name,content:proposed.content,styleIntent:proposed.styleIntent},null,2)}</pre></div></div><p className="warning-text">Check source fidelity manually before accepting. Structural validation cannot establish semantic preservation.</p><div className="actions"><button type="button" className="approve" onClick={applyProposal}>Apply proposed change</button><button type="button" className="secondary" onClick={()=>{setProposed(null);setRefineStatus('idle');}}>Discard proposal</button></div></div>}
            <p className="hint">After applying a change, the selected section's approval is revoked. Unchanged sections retain approval. History is session-only.</p>
          </div>
          <div className="review-summary">{allApproved?'All four sections approved locally. Fragment generation is deliberately not available in Phase 3.':'Review and approve all four sections to complete the local blueprint review. No resources are created.'}</div>
        </>}
      </section>
    </div>
    <section className="panel diagnostics"><div className="panel-heading"><h2>Integration diagnostics</h2><button type="button" className="secondary small" onClick={()=>setDebug(!debug)}>{debug?'Hide diagnostics':'Show diagnostics'} ({events.length} events)</button></div>
      {debug&&<div className="diagnostic-grid"><div><h3>Invocation context preview</h3><pre>{JSON.stringify({agentDefinitionExternalReferenceCode:agentERC,context:{...analyzerContext(project),request:project.source.text.trim()}},null,2)}</pre></div><div><h3>Live event monitor</h3><div className="events">{events.length?events.map((e,i)=><details key={i}><summary>{e.time} · {e.event}</summary><pre>{JSON.stringify(e.data,null,2)}</pre></details>):<p className="hint">No events yet.</p>}</div></div></div>}
    </section><footer>Phase 3 keeps the Analyzer and Refiner read-only. Changes, approvals, and revision history remain in this browser session. No DXP resources are created. Closing SSE does not cancel server-side agent execution.</footer>
  </div>;
}
class AIExperienceStudioPhase4SDK extends HTMLElement {
  private root:ReturnType<typeof createRoot>|null=null;
  connectedCallback(){if(!this.root){this.root=createRoot(this);this.root.render(<App/>);}}
  disconnectedCallback(){this.root?.unmount();this.root=null;}
}
if(!customElements.get('ai-experience-studio-phase4-sdk-v040'))customElements.define('ai-experience-studio-phase4-sdk-v040',AIExperienceStudioPhase4SDK);
