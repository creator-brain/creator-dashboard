import { useEffect,useRef,useState } from 'react'
import { FileText, Sparkles, History, UserRound, Copy, Download, Link2, AlertCircle } from 'lucide-react'
import { api } from './model.js'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { outputMarkdown } from './scripting-markdown.js'
import { referenceSource } from './scripting-reference.js'
import { Field, ReferenceVideo, useWatchProgress, WatchActivity } from './WatchComponents.jsx'
import { BRAND_WORKSHEET, WORKSHEET_ANSWER_LIMIT } from './brandWorksheet.js'
const blankProfile={name:'',identity:'',northStar:'',audience:'',voice:'',worksheet:{}}
const blankRef={url:'',title:'',transcript:'',notes:'',description:'',observations:''}
const post=(path,body)=>api('/scripting/'+path,{method:'POST',body:JSON.stringify(body)})
function BrandWorksheet({answers, onChange, disabled}) {
 return <section className="space-y-2" aria-label="Brand Identity Worksheet">
  <h3 className="font-semibold">Brand Identity Worksheet</h3>
  <p className="text-sm text-base-content/70">Answer any questions that help. Use your notes to write the Brand Identity and Content North Star below.</p>
  {BRAND_WORKSHEET.map(({title, questions})=><details key={title} name="brand-worksheet" className="rounded-box border border-base-300">
   <summary className="cursor-pointer px-4 py-3 font-medium">{title}</summary>
   <div className="space-y-4 px-4 pb-4">
    {questions.map(([id, question])=><Field key={id} label={question} value={answers?.[id]}
     onChange={value=>onChange(id,value)} rows={3} disabled={disabled} maxLength={WORKSHEET_ANSWER_LIMIT}/>)}
   </div>
  </details>)}
 </section>
}
function Result({value,empty,limitHeight=true}) {
 if (!value) return <div className="flex min-h-38 flex-col items-center justify-center text-center text-sm text-base-content/60">
  <FileText className="mb-3 opacity-60" size={30}/>{empty}
 </div>
 return <div aria-live="polite"
  className={`studio-markdown w-full min-w-0 overflow-auto text-sm leading-relaxed wrap-anywhere ${limitHeight?'max-h-[650px]':'flex-1'}`}>
  <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml disallowedElements={['img']}
   components={{a:props=>{const {node,...anchor}=props;return <a {...anchor} target="_blank" rel="noopener noreferrer"/>}}}>
   {outputMarkdown(value)}
  </ReactMarkdown>
 </div>
}
function ScriptFeedback({draft,connected,connecting,onConnect,onCancelConnect}){
 const [conversation,setConversation] = useState([])
 const [question,setQuestion] = useState('')
 const [sending,setSending] = useState(false)
 const [error,setError] = useState('')
 const activeRequest = useRef(null)
 useEffect(()=>()=>activeRequest.current?.abort(),[])

 async function ask(event) {
  event.preventDefault()
  const message = question.trim()
  if (!message || !connected || activeRequest.current) return
  const controller = new AbortController()
  activeRequest.current = controller
  setSending(true)
  setError('')
  try {
   const result = await api('/scripting/draft/feedback',{
    method:'POST',
    body:JSON.stringify({script:draft.text,question:message,conversation:conversation.slice(-6),consent:true}),
    signal:controller.signal,
   })
   if (controller.signal.aborted) return
   setConversation(turns=>[...turns,{question:message,reply:result.text,model:result.model}])
   setQuestion('')
  } catch (problem) {
   if (!controller.signal.aborted) setError(problem.message)
  } finally {
   activeRequest.current = null
   if (!controller.signal.aborted) setSending(false)
  }
 }
 return <section className="card min-w-0 border border-base-300 bg-base-100" aria-labelledby="script-feedback-title">
  <div className="card-body min-w-0 p-4">
   <h2 id="script-feedback-title" className="card-title text-base">Chat about this script</h2>
   {conversation.map(({question,reply,model},index)=><article key={index} className="space-y-2 border-t border-base-300 py-3">
    <p className="whitespace-pre-wrap wrap-anywhere text-sm"><strong>You</strong> {question}</p>
    <Result value={{mode:'ChatGPT',model,text:reply}} limitHeight={false}/>
   </article>)}
   {!connected&&<div className="flex flex-wrap items-center gap-2">
    <button type="button" className="btn btn-outline btn-sm" disabled={connecting}
     onClick={()=>onConnect(setError)}>{connecting?'Waiting for ChatGPT sign-in…':'Continue with ChatGPT'}</button>
    {connecting&&<button type="button" className="btn btn-ghost btn-sm" onClick={onCancelConnect}>Cancel sign-in</button>}
   </div>}
   <form onSubmit={ask} className="space-y-2">
    <Field label="Ask for improvements" value={question} onChange={setQuestion} rows={3}
     maxLength={3000} disabled={sending} placeholder="How could I make the opening hook stronger?"
     help="Sending shares the current draft, your question, and recent replies with ChatGPT."/>
    <button type="submit" className="btn btn-primary btn-sm" disabled={!connected||sending||!question.trim()}>
     {sending?'Waiting for suggestions…':'Send to ChatGPT'}
    </button>
   </form>
   {sending&&<p role="status" className="sr-only">ChatGPT is reviewing your script.</p>}
   {error&&<div role="alert" className="alert alert-error text-sm">{error}</div>}
  </div>
 </section>
}
export default function ScriptingStudio({hosted=false,sessionHistory=[],setSessionHistory,initialIdeation}){
 const [state,setState]=useState({profiles:[],history:[],sample:null}),[tab,setTab]=useState('workspace'),[profile,setProfile]=useState(blankProfile),[profileId,setProfileId]=useState(''),[reference,setReference]=useState(()=>({...blankRef,...initialIdeation?.reference})),[brief,setBrief]=useState(initialIdeation?.angle || ''),[style,setStyle]=useState(''),[engine,setEngine]=useState('local'),[consent,setConsent]=useState(false),[analysis,setAnalysis]=useState(initialIdeation?.analysis || null),[draft,setDraft]=useState(null),[busy,setBusy]=useState(''),[notice,setNotice]=useState(''),[err,setErr]=useState('')
 const [draftConsent, setDraftConsent] = useState(false)
 const [draftError, setDraftError] = useState('')
 const [draftProvider, setDraftProvider] = useState('gemini')
 const [draftConnecting, setDraftConnecting] = useState(false)
 const draftSignIn = useRef(null)
 const [watchMode, setWatchMode] = useState(() =>
  new URLSearchParams(window.location.search).get('watch')==='chatgpt' ? 'chatgpt' : 'local')
 const [chatGPT, setChatGPT] = useState(null)
 const chatGPTWatch = !hosted && watchMode === 'chatgpt'
 const chatGPTDraft = !hosted && draftProvider === 'chatgpt'
 const draftProviderName = chatGPTDraft ? 'ChatGPT' : 'Gemini'
 const needsChatGPT = chatGPTWatch || chatGPTDraft || (!hosted&&Boolean(draft?.text))
 const analysisPanel = useRef(null)
 const draftPanel = useRef(null)
 const hasTextEvidence = Boolean(reference.transcript.trim() || reference.observations.trim())
 const selectedProfile = state.profiles.find(item=>item.id===profileId)
 const canDraft = Boolean(analysis && selectedProfile && brief.trim())
 const [videoConsent, setVideoConsent] = useState(false)
 const [frames, setFrames] = useState([])
 const {progress:watchProgress,running:watchInProgress,reset:resetWatchProgress} = useWatchProgress(!hosted&&tab==='workspace',busy==='watch')
 const refresh=async()=>setState(await api('/scripting/state'))
 const history = hosted ? sessionHistory : state.history
 function rememberSession(item) {
  if (hosted) setSessionHistory(items=>[{id:crypto.randomUUID(),date:new Date().toISOString(),...item},...items.slice(0,19)])
 }
 useEffect(()=>{refresh().catch(e=>setErr(e.message))},[])
 useEffect(()=>()=>draftSignIn.current?.(),[])
 useEffect(()=>{
  if (!needsChatGPT) return
  const controller = new AbortController()
  api('/scripting/chatgpt/status',{signal:controller.signal}).then(status=>{
   if (controller.signal.aborted) return
   setChatGPT(status)
   if (status.signInResult) setNotice(status.signInResult)
   const url = new URL(window.location.href)
   if (url.searchParams.get('watch')==='chatgpt') {
    url.searchParams.delete('watch')
    window.history.replaceState(window.history.state,'',url)
   }
  }).catch(error=>{if (!controller.signal.aborted) setErr(error.message)})
  return ()=>controller.abort()
 },[needsChatGPT])
 const refField=(name)=>(v)=>setReference(prev=>({...prev,[name]:v}));const profileField=(name)=>(v)=>setProfile(prev=>({...prev,[name]:v}));const options={ai:engine==='gemini',consent}
 async function action(name,fn){setBusy(name);setErr('');setNotice('');try{await fn()}catch(e){setErr(e.message)}finally{setBusy('')}}
 async function saveProfile() {
  const edited = {...profile, id: profile.id || crypto.randomUUID()}
  setProfile(edited)
  await action('profile', async () => {
   const saved = await post('profile', edited)
   setProfile(saved)
   setProfileId(saved.id)
   await refresh()
   setNotice(saved.storage === 'notion' ? 'Brand profile saved to Notion.' : 'Brand profile saved locally.')
  })
 }
 function loadReference(value, output = null, images = []) {
  setReference({...blankRef, ...value})
  setAnalysis(output)
  setFrames(images)
  setDraft(null)
 }
 function editEvidence(field, value) {
  refField(field)(value)
  setAnalysis(null)
  setDraft(null)
 }
 async function connectChatGPT() {
  await action('chatgpt-connect',async()=>{
   const {url} = await post('chatgpt/connect',{})
   window.location.assign(url)
  })
 }
 async function connectDraftChatGPT(reportError=setDraftError) {
  const popup = window.open('about:blank','_blank','popup,width=580,height=760')
  reportError('')
  if (!popup) {
   reportError('Allow pop-ups for this dashboard, then try connecting ChatGPT again.')
   return
  }
  setDraftConnecting(true)
  setDraftConsent(false)
  const controller = new AbortController()
  let poll
  let deadline
  function cleanup() {
   clearTimeout(poll)
   clearTimeout(deadline)
   controller.abort()
   if (!popup.closed) popup.close()
   draftSignIn.current = null
  }
  draftSignIn.current = cleanup
  try {
   const {url,draftAttempt} = await api('/scripting/chatgpt/connect',{
    method:'POST',body:JSON.stringify({returnTo:'draft'}),signal:controller.signal,
   })
   if (controller.signal.aborted) return
   popup.location.replace(url)
   async function checkSignIn() {
    let finished = false
    try {
     const query = new URLSearchParams({draftAttempt})
     const status = await api('/scripting/chatgpt/status?'+query,{signal:controller.signal})
     if (controller.signal.aborted) return
     if (status.signInResult) {
      finished = true
      setChatGPT(status)
      if (status.signInResult==='ChatGPT connected.') setNotice(status.signInResult)
      else reportError(status.signInResult)
     }
    } catch (error) {
     finished = true
     if (!controller.signal.aborted) reportError(error.message)
    } finally {
     if (!controller.signal.aborted) {
      if (finished) {
       cleanup()
       setDraftConnecting(false)
      } else poll = setTimeout(checkSignIn,750)
     }
    }
   }
   poll = setTimeout(checkSignIn,750)
   deadline = setTimeout(()=>{
    cleanup()
    setDraftConnecting(false)
    reportError('ChatGPT sign-in timed out. Try connecting again.')
   },600_000)
  } catch (error) {
   if (!controller.signal.aborted) {
    cleanup()
    setDraftConnecting(false)
    reportError(error.message)
   }
  }
 }
 function cancelDraftSignIn() {
  draftSignIn.current?.()
  setDraftConnecting(false)
 }
 async function disconnectChatGPT() {
  await action('chatgpt-disconnect',async()=>{
   setChatGPT(await post('chatgpt/disconnect',{}))
   setVideoConsent(false)
   setDraftConsent(false)
  })
 }
 async function inspectReference() {
  resetWatchProgress()
  await action('watch', async () => {
   const result = await post('watch', {url: reference.url, mode: watchMode, consent: videoConsent})
   const imported = result.reference
   if (imported.url === referenceSource(reference)?.url) {
    if (!imported.transcript) imported.transcript = reference.transcript
    if (!imported.thumbnail) imported.thumbnail = reference.thumbnail
   }
   loadReference(imported, result.analysis, result.frames)
   if (result.analysis) await refresh()
   setNotice(result.warning || (chatGPTWatch
    ? 'ChatGPT reference analysis is ready and saved in History.'
    : watchMode==='visual'
     ? 'Watch frames and on-screen text are ready. Review them in Reference and Reference analysis.'
     : imported.transcript
      ? 'Watch evidence is ready. Review the transcript and add observations from the frames.'
      : 'Watch found visual evidence. Add timestamped observations or paste a transcript to continue.'))
   if (chatGPTWatch) analysisPanel.current?.scrollIntoView({block:'nearest'})
  })
 }
 async function analyzeText() {
  await action('analyse', async () => {
   const output = await post('analyze',{reference,...options})
   setAnalysis(output)
   rememberSession({title:reference.title||'Reference analysis',type:'analysis',reference,output})
   setDraft(null)
   setNotice(hosted?'Text analysis is ready.':'Text analysis is ready in Reference analysis and saved in History.')
   analysisPanel.current?.scrollIntoView({block:'nearest'})
   await refresh()
  })
 }
 async function generateDraft(ai) {
  setDraftError('')
  setDraft(null)
  await action(ai ? 'draft' : 'outline', async () => {
   try {
    const result = await post('draft', {
     profileId, brief, style, analysis, reference: referenceSource(reference), useLocalProfile: selectedProfile?.storage==='local',
     ai, provider: ai ? draftProvider : undefined, consent: ai && (!chatGPTDraft || draftConsent),
    })
    setDraft(result)
    rememberSession({title:brief.slice(0,70),type:'draft',reference:referenceSource(reference),profileId,output:result})
    const message = ai ? 'AI script ready' : 'Outline ready'
    setNotice(message+(hosted?'.':' and saved in History.'))
    await refresh()
   } catch (error) {
    setDraftError(error.message)
   }
  })
 }
 async function copy(value){try{await navigator.clipboard.writeText(outputMarkdown(value));setNotice('Markdown copied.')}catch{setErr('Clipboard unavailable. Select and copy the output text.')}}
 function exportDraft(){const url=URL.createObjectURL(new Blob([outputMarkdown(draft)],{type:'text/markdown;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='creator-script.md';a.click();URL.revokeObjectURL(url)}
 return <div className="space-y-5"><div className="flex flex-wrap items-start justify-between gap-4"><div className="border-l-4 border-secondary pl-4"><p className="text-xs font-semibold tracking-widest text-base-content/65">CONTENT SYSTEM</p><h1 className="font-display text-3xl font-semibold">Scripting Studio</h1><p className="mt-1 text-sm text-base-content/70">Reference → analysis → your brand and story → original draft</p></div><label className="flex min-w-52 flex-col gap-1 text-xs font-semibold">Reference text engine<select aria-label="Reference text engine" className="select select-bordered select-sm" value={engine} onChange={e=>{setEngine(e.target.value);setConsent(false)}}><option value="local">Local breakdown</option><option value="gemini">Gemini (AI analysis)</option></select></label></div>
 {engine==='gemini'&&<label className="alert alert-info items-start text-sm"><input type="checkbox" className="checkbox checkbox-sm" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>Allow Gemini to analyse the reference text and visual observations. Free-tier content may be used to improve Google’s products.</span></label>}
 <nav className="tabs tabs-bordered" aria-label="Scripting Studio pages">{[['workspace','Workspace',Sparkles],['profiles','Brand profiles',UserRound],['history',hosted?'Session history':'History',History]].map(([id,label,Icon])=><button key={id} className={`tab gap-2 ${tab===id?'tab-active font-semibold':''}`} onClick={()=>setTab(id)}><Icon size={15}/>{label}</button>)}</nav>
 {state.profileError&&<div className="alert alert-warning text-sm" role="alert">
 <AlertCircle size={17}/><span>{state.profileError}</span>
 <button className="btn btn-sm" disabled={Boolean(busy)} onClick={()=>action('profiles',refresh)}>Refresh profiles</button>
 </div>}
 {err&&<div className="alert alert-error text-sm" role="alert"><AlertCircle size={17}/>{err}</div>}{notice&&<div role="status" className="alert alert-success text-sm">{notice}</div>}
 {tab==='workspace'&&<><div className="grid grid-cols-2 gap-2 rounded-box bg-base-100 p-3 text-xs font-medium sm:grid-cols-4"><div>01 · Reference</div><div>02 · Analyse</div><div>03 · Contextualise</div><div>04 · Draft</div></div><div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)]">
 <div className="card bg-base-100 border border-base-300">
  <div className="card-body p-4 space-y-2">
   <div className="flex justify-between items-center">
    <h2 className="card-title text-base"><Link2 size={17}/>Reference</h2>
    <button className="btn btn-xs btn-ghost" disabled={!state.sample || Boolean(busy)} onClick={()=>loadReference(state.sample)}>Load example</button>
   </div>
   <Field label="Public Instagram, TikTok, or YouTube URL" disabled={Boolean(busy)} value={reference.url} onChange={value=>loadReference({url:value})} placeholder="https://www.instagram.com/reel/…"/>
   <ReferenceVideo value={reference} frame={frames[0]}/>
   {!hosted&&<>
   <label className="form-control block space-y-1.5 text-sm font-medium">
    <span>Watch mode</span>
    <select className="select select-bordered w-full" value={watchMode} disabled={Boolean(busy)}
     onChange={event=>{setWatchMode(event.target.value);setVideoConsent(false)}}>
     <option value="local">Local · frames and transcript</option>
     <option value="chatgpt">Watch + ChatGPT · frames and transcript</option>
     <option value="visual">Local · frames and on-screen text</option>
    </select>
   </label>
   {chatGPTWatch&&<div className="space-y-2">
    {chatGPT?.connected?<div className="flex flex-wrap items-center gap-2 text-sm">
     <span>{chatGPT.email ? 'Connected as '+chatGPT.email : 'ChatGPT connected'}</span>
     <button type="button" className="btn btn-ghost btn-xs" disabled={Boolean(busy)||watchInProgress} onClick={disconnectChatGPT}>Disconnect</button>
     <button type="button" className="btn btn-ghost btn-xs" disabled={Boolean(busy)||watchInProgress} onClick={connectChatGPT}>Reconnect</button>
    </div>:<button type="button" className="btn btn-outline btn-sm" disabled={Boolean(busy)||watchInProgress} onClick={connectChatGPT}>Continue with ChatGPT</button>}
    <label className="flex items-start gap-2 text-sm">
     <input type="checkbox" className="checkbox checkbox-sm" checked={videoConsent} disabled={Boolean(busy)||!chatGPT?.connected}
      onChange={event=>setVideoConsent(event.target.checked)}/>
     <span>Allow Watch to send timestamped frames and the transcript to OpenAI using your ChatGPT plan.</span>
    </label>
   </div>}
   <button className="btn btn-primary btn-sm" disabled={Boolean(busy)||watchInProgress||!reference.url.trim()||(chatGPTWatch&&(!videoConsent||!chatGPT?.connected))}
    onClick={inspectReference}>{watchInProgress?'Watch is processing…':'Run Watch'}</button>
   <WatchActivity progress={watchProgress?.job?.mode==='thumbnails' ? null : watchProgress} starting={watchInProgress} onHistory={()=>setTab('history')}/>
   </>}
   <button className="btn btn-ghost btn-sm" disabled={Boolean(busy)||!reference.url.trim()} onClick={()=>action('import',async()=>{
    const imported=await post('reference',{url:reference.url})
    loadReference({...imported,transcript:imported.transcript||reference.transcript,observations:reference.observations})
    setNotice(imported.transcript?'Captions imported.':hosted?'Reference ready. Add a transcript or visual notes.':'Metadata imported. Paste captions or run Watch.')
   })}>{busy==='import'?'Importing…':'Import metadata & captions'}</button>
   <Field label="Title" value={reference.title} onChange={refField('title')}/>
   <Field label="Transcript" rows={8} value={reference.transcript} onChange={value=>editEvidence('transcript',value)}
    placeholder={hosted?'Paste the spoken words or import available captions.':'Watch fills this when captions or a local transcript are available.'}/>
   {frames.length>0&&<details open className="space-y-2">
    <summary className="cursor-pointer text-sm font-medium">Watch frames ({frames.length})</summary>
    <div className="grid grid-cols-2 gap-2">{frames.map(({timestamp,image},index)=>
     <figure key={index} className="space-y-1"><img src={image} alt={'Watch frame at '+timestamp} className="w-full rounded-box"/>
      <figcaption className="text-xs tabular-nums">{timestamp}</figcaption></figure>
    )}</div>
   </details>}
   <Field label={hosted?'Visual observations':'Visual observations / Watch report'} rows={4} value={reference.observations}
    onChange={value=>editEvidence('observations',value)} placeholder="Add timestamped notes about visuals, cuts, or on-screen text."/>
   {reference.notes&&<p className="text-xs text-base-content/65">{reference.notes}</p>}
   <button className="btn btn-outline btn-sm"
    disabled={Boolean(busy)||!hasTextEvidence||(options.ai&&!consent)}
    onClick={analyzeText}>
    {busy==='analyse'?'Analysing…':'Analyse text evidence'}
   </button>
   {!hasTextEvidence&&<p className="text-xs text-base-content/65">Add a transcript or visual observations to analyse.</p>}
  </div>
 </div>
 <div ref={analysisPanel} className="card min-w-0 bg-base-100 border border-base-300">
  <div className="card-body min-w-0 p-4">
   <div className="flex flex-wrap items-center justify-between gap-2">
    <h2 className="card-title text-base">Reference analysis</h2>
    <button className="btn btn-xs btn-ghost" disabled={!analysis} onClick={()=>copy(analysis)}><Copy size={13}/>Copy Markdown</button>
   </div>
   <Result value={analysis} empty="Hook, structure, CTA and evidence-based adaptation will appear here." limitHeight={false}/>
  </div>
 </div>
 <div className="card bg-base-100 border border-base-300">
  <div className="card-body p-4 space-y-2">
   <div className="flex justify-between items-center">
    <h2 className="card-title text-base">Make it your own</h2>
    <button className="btn btn-xs btn-ghost" onClick={()=>setTab('profiles')}>Profiles</button>
   </div>
   <label className="text-sm font-medium space-y-1.5">Brand profile
    <select className="select select-bordered w-full" value={profileId} onChange={event=>setProfileId(event.target.value)}>
     <option value="">Choose a saved profile</option>
     {state.profiles.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
   </label>
   <Field label="Your context / brief" rows={5} value={brief} onChange={setBrief}
    placeholder="A real experience, lesson or angle. Include facts and the payoff."/>
   <Field label="Style guide / best-script notes (optional)" rows={4} value={style} onChange={setStyle}
    placeholder="Paste relevant tone or style notes."/>
   {!hosted&&<label className="block space-y-1.5 text-sm font-medium">Script engine
    <select className="select select-bordered w-full" value={draftProvider} disabled={Boolean(busy)||draftConnecting}
     onChange={event=>{setDraftProvider(event.target.value);setDraftConsent(false);setDraftError('')}}>
     <option value="gemini">Gemini</option>
     <option value="chatgpt">ChatGPT plan</option>
    </select>
   </label>}
   {chatGPTDraft&&<div className="flex flex-wrap items-center gap-2 text-sm">
    {chatGPT?.connected&&<span>{chatGPT.email ? 'Connected as '+chatGPT.email : 'ChatGPT connected'}</span>}
    <button type="button" className="btn btn-outline btn-xs" disabled={Boolean(busy)||draftConnecting}
     onClick={()=>connectDraftChatGPT()}>
     {draftConnecting?'Waiting for ChatGPT sign-in…':chatGPT?.connected?'Reconnect ChatGPT':'Continue with ChatGPT'}
    </button>
    {draftConnecting&&<button type="button" className="btn btn-ghost btn-xs" onClick={cancelDraftSignIn}>Cancel sign-in</button>}
   </div>}
   {chatGPTDraft?<label className="flex items-start gap-2 text-sm">
    <input type="checkbox" className="checkbox checkbox-sm" checked={draftConsent}
     disabled={Boolean(busy)||draftConnecting||(chatGPTDraft&&!chatGPT?.connected)}
     onChange={event=>setDraftConsent(event.target.checked)}/>
    <span>Allow ChatGPT to use the reference analysis, saved brand profile, brief, and style notes to write the script.</span>
   </label>:<p id="gemini-draft-disclosure" className="text-xs text-base-content/70">
    Generating a script sends the reference analysis, saved brand profile, brief, and style notes to Gemini.
   </p>}
   {!canDraft&&<p className="text-xs text-base-content/65">Complete a reference analysis, choose a brand profile, and enter a brief to draft.</p>}
   <button type="button" className="btn btn-primary btn-sm"
    aria-describedby={chatGPTDraft?undefined:'gemini-draft-disclosure'}
    disabled={Boolean(busy)||!canDraft||draftConnecting||(chatGPTDraft&&(!chatGPT?.connected||!draftConsent))}
    onClick={()=>generateDraft(true)}>{busy==='draft'?'Writing with '+draftProviderName+'…':'Generate AI script'}</button>
   <button type="button" className="btn btn-ghost btn-sm" disabled={Boolean(busy)||!canDraft}
    onClick={()=>generateDraft(false)}>{busy==='outline'?'Creating outline…':'Create local outline'}</button>
   {draftError&&<div role="alert" className="alert alert-error text-sm"><AlertCircle size={16}/>{draftError}</div>}
  </div>
 </div></div>
 <div ref={draftPanel} className="card bg-base-100 border border-base-300"><div className="card-body p-4"><div className="flex justify-between items-center flex-wrap"><h2 className="card-title text-base">Generated script</h2><div className="flex gap-2"><button className="btn btn-ghost btn-xs" disabled={!draft} onClick={()=>copy(draft)}><Copy size={13}/>Copy Markdown</button><button className="btn btn-outline btn-xs" disabled={!draft} onClick={exportDraft}><Download size={13}/>Export .md</button></div></div><Result value={draft} empty={busy==='draft'?draftProviderName+' is writing from your reference analysis, brand profile, and brief.':'Your generated script or local outline will appear here.'}/></div></div>
 {!hosted&&draft?.text&&<ScriptFeedback draft={draft} connected={chatGPT?.connected} connecting={draftConnecting}
  onConnect={connectDraftChatGPT} onCancelConnect={cancelDraftSignIn}/>}
 </>}
 {tab==='profiles'&&<div className="card bg-base-100 border border-base-300 max-w-4xl">
  <div className="card-body">
   <div className="flex flex-wrap justify-between items-center gap-2">
    <h2 className="card-title">Brand Profiles</h2>
    <div className="flex gap-2">
     <button className="btn btn-ghost btn-sm" disabled={Boolean(busy)} onClick={()=>action('profiles',refresh)}>Refresh profiles</button>
     <button className="btn btn-outline btn-sm" disabled={Boolean(busy)} onClick={()=>setProfile(blankProfile)}>New profile</button>
    </div>
   </div>
   <div className="flex flex-wrap gap-2">
    {state.profiles.map(p=><button className={`btn btn-sm ${profile.id===p.id?'btn-primary':'btn-outline'}`}
     key={p.id} disabled={Boolean(busy)} onClick={()=>setProfile(p)}>
     {p.name}{state.profileStorage==='notion'&&p.storage==='local'&&<span className="text-xs opacity-70">Local</span>}
    </button>)}
   </div>
   <Field label="Profile name" value={profile.name} onChange={profileField('name')} placeholder="e.g. Creator brand"/>
   <BrandWorksheet key={profile.id || 'new'} answers={profile.worksheet} disabled={busy==='profile'}
    onChange={(id,value)=>setProfile(previous=>({...previous,worksheet:{...previous.worksheet,[id]:value}}))}/>
   <Field label="Brand Identity" value={profile.identity} onChange={profileField('identity')} rows={5}
    help="Describe who you are, your brand voice, tone, target audience, and values."/>
   <Field label="Content North Star" value={profile.northStar} onChange={profileField('northStar')} rows={4}
    help="What is the mission behind your content? What should every video achieve?"/>
   <button className="btn btn-primary self-start" disabled={Boolean(busy)||!profile.name.trim()||Boolean(state.profileError)} onClick={saveProfile}>
    {state.profileStorage==='notion'?'Save to Notion':'Save profile'}
   </button>
   <p className="text-xs text-base-content/65">{state.profileStorage==='notion'
    ? 'Profiles are loaded from Notion. To copy an existing local profile into Notion, select it and save.'
    : 'Profiles are stored locally. Configure the Brand Profiles data source to save them in Notion.'}</p>
  </div>
 </div>}
 {tab==='history'&&<div className="card bg-base-100 border border-base-300"><div className="card-body"><h2 className="card-title">{hosted?'Work in this session':'Saved work'}</h2>{hosted&&<p className="text-sm text-base-content/65">Copy or download work you want to keep before reloading the dashboard.</p>}{history.length===0?<p className="text-sm text-base-content/65">No analyses or drafts yet.</p>:history.map(h=><button className="flex items-center justify-between gap-3 rounded-box border border-base-300 p-3 text-left hover:bg-base-200" key={h.id} onClick={()=>{if(h.type==='analysis'){loadReference(h.reference,h.output)}else{loadReference(h.reference||blankRef);setDraft(h.output);setProfileId(h.profileId||'')}setTab('workspace')}}><span className="font-medium">{h.title}</span><span className="text-xs text-base-content/65">{h.type} · {new Date(h.date).toLocaleString()}</span></button>)}</div></div>}
 </div>
}
