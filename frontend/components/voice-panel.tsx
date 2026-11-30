"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AudioLines, Check, Mic, Send, Square, Volume2 } from "lucide-react";
import { api, ApiError, type Action, type ActionInput, type Dashboard, type Service, type VoiceResult, type VoiceTranscript } from "../lib/data";
import { examples, languages, speechLocale, type Dictionary } from "../lib/languages";
import { portalExamples, stockCommand, usePortalTranslation } from "../lib/portal-i18n";
import { ActionSummary, EntryForm, Notice } from "./operations";

interface Recognition extends EventTarget {
  lang:string;
  continuous:boolean;
  interimResults:boolean;
  onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;
  onerror:((e:{error:string})=>void)|null;
  onend:(()=>void)|null;
  start():void;
  stop():void;
  abort():void;
}

type SpeechWindow=Window & {
  SpeechRecognition?:new()=>Recognition;
  webkitSpeechRecognition?:new()=>Recognition;
};
type Turn={speaker:"merchant"|"assistant";text:string;language:string};

export function VoiceLanguagePicker({value,onChange,disabled}: {value:string; onChange:(value:string)=>void; disabled?:boolean}) {
  const {t}=usePortalTranslation();
  return <select className="voice-language" aria-label={t("Voice input language")} value={value} disabled={disabled}
    onChange={event=>onChange(event.target.value)}>
    <option value="auto">{t("Auto-detect")}</option>
    {languages.map(([id,name,native])=><option key={id} value={id}>{id==="en"?name:native+" · "+name}</option>)}
  </select>;
}

export default function VoicePanel({initial,autoStart,productEntry,data,token,demo,language,voiceLanguage,onVoiceLanguage,copy,service,onSaved,onManualEntry,onInventory}:{
  initial:string;autoStart:boolean;productEntry:boolean;data:Dashboard;token?:string;demo:boolean;language:string;voiceLanguage:string;
  onVoiceLanguage:(language:string)=>void;copy:Dictionary;service?:Service|null;onSaved:()=>void;onManualEntry?:()=>void;onInventory?:()=>void;
}) {
  const [text,setText]=useState(initial);
  const [turns,setTurns]=useState<Turn[]>([]);
  const [listening,setListening]=useState(false);
  const [busy,setBusy]=useState(false);
  const [audioBusy,setAudioBusy]=useState(false);
  const [manualPlayback,setManualPlayback]=useState(false);
  const [audioError,setAudioError]=useState("");
  const [cloudUnavailable,setCloudUnavailable]=useState(false);
  const [error,setError]=useState("");
  const [action,setAction]=useState<Action|null>(null);
  const [productMode,setProductMode]=useState(productEntry);
  const [editing,setEditing]=useState<ActionInput|null>(null);
  const [draft,setDraft]=useState<Record<string,unknown>|undefined>();
  const [clarification,setClarification]=useState<string|undefined>();
  const [productChoices,setProductChoices]=useState<NonNullable<VoiceResult["product_choices"]>>([]);
  const [detectedLanguage,setDetectedLanguage]=useState<string|null>(null);
  const inputRef=useRef<HTMLInputElement>(null);
  const feed=useRef<HTMLDivElement>(null);
  const audio=useRef<HTMLAudioElement|null>(null);
  const audioUrl=useRef<string|null>(null);
  const audioRequest=useRef<AbortController|null>(null);
  const speech=useRef<Recognition|null>(null);
  const stream=useRef<MediaStream|null>(null);
  const recorder=useRef<MediaRecorder|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const active=useRef(false);
  const request=useRef<{text:string;id:string}|null>(null);
  const autoAttempt=useRef(false);
  const pending=action?.status==="pending" ? action : null;
  const { t }=usePortalTranslation();
  const ready=demo || service!==undefined;
  const cloud=Boolean(token && service?.cloud_asr && !cloudUnavailable && typeof window!=="undefined"
    && navigator.mediaDevices && "MediaRecorder" in window);
  const autoDetect=!demo && voiceLanguage==="auto";
  const pinnedLanguage=demo || autoDetect ? language : voiceLanguage;
  const suggestions=portalExamples(language);

  function stopResources(){
    if(timer.current) clearTimeout(timer.current);
    timer.current=null;
    stream.current?.getTracks().forEach(t=>t.stop());
    stream.current=null;
  }

  function stopAudio(){
    audioRequest.current?.abort();
    audioRequest.current=null;
    window.speechSynthesis?.cancel();
    audio.current?.pause();
    audio.current?.removeAttribute("src");
    if(audioUrl.current) URL.revokeObjectURL(audioUrl.current);
    audioUrl.current=null;
  }

  useEffect(()=>{
    active.current=true;
    return ()=>{
      active.current=false;
      speech.current?.abort();
      if(recorder.current && recorder.current.state!=="inactive"){
        recorder.current.onstop=null;
        recorder.current.stop();
      }
      stopResources();
      stopAudio();
    };
  },[]);

  useEffect(()=>{
    if(autoStart && ready && !autoAttempt.current) {
      autoAttempt.current=true;
      const startTimer=setTimeout(()=>void start(),0);
      return ()=>{clearTimeout(startTimer);autoAttempt.current=false;};
    }
    // Each opening can request the microphone once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[autoStart,ready]);

  useEffect(()=>{
    if(turns.length) feed.current?.scrollTo({top:feed.current.scrollHeight,behavior:"smooth"});
  },[turns]);

  async function speak(message:string, replyLanguage:string, reportError = true) {
    if(!message) return;
    const locale=speechLocale(replyLanguage);
    stopAudio();
    setAudioError("");
    setManualPlayback(false);
    setAudioBusy(true);
    const controller=new AbortController();
    audioRequest.current=controller;
    const unavailable=()=>{
      if (reportError && active.current && !controller.signal.aborted)
        setAudioError("Audio is unavailable right now. You can still read the reply.");
    };
    try {
      if(token && service?.cloud_tts_languages.includes(replyLanguage)) {
        try {
          const response=await fetch("/api/udyam/voice/respond",{
            method:"POST",signal:controller.signal,headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
            body:JSON.stringify({text:message,language:replyLanguage}),
          });
          if(response.ok && response.headers.get("content-type")?.startsWith("audio/")) {
            const clip=await response.blob();
            if(!active.current || controller.signal.aborted) return;
            const player=audio.current;
            if(player && clip.size) {
              audioUrl.current=URL.createObjectURL(clip);
              player.src=audioUrl.current;
              try {await player.play();return;}
              catch(error) {
                if(controller.signal.aborted || !active.current) return;
                if(error instanceof DOMException && error.name==="NotAllowedError") {
                  setManualPlayback(true);
                  return;
                }
              }
            }
          }
        } catch { /* Use an installed voice when the provider is unreachable. */ }
      }
      if(!active.current || controller.signal.aborted) return;
      if(!("speechSynthesis" in window)) {unavailable();return;}
      const voices=speechSynthesis.getVoices();
      const suitable=voices.find(v=>v.lang.toLowerCase()===locale.toLowerCase()) ??
        voices.find(v=>v.lang.split("-")[0]===locale.split("-")[0]);
      if(!suitable && replyLanguage!=="en") {
        unavailable();
        return;
      }
      const utterance=new SpeechSynthesisUtterance(message);
      utterance.lang=locale;
      if(suitable) utterance.voice=suitable;
      utterance.onerror=event=>{if(event.error!=="canceled" && event.error!=="interrupted") unavailable();};
      speechSynthesis.speak(utterance);
    } finally {if(active.current && audioRequest.current===controller) setAudioBusy(false);}
  }

  async function send(message:string, fromVoice=false, translatedAudio=false, commandLanguage=pinnedLanguage, productChoice?:string) {
    const command=message.trim();
    if(!command || busy) return;
    setError("");setBusy(true);
    const requestText=productChoice?`${productChoice}:${command}`:command;
    if(request.current?.text!==requestText) request.current={text:requestText,id:crypto.randomUUID()};
    try {
      const demoExample=demo && language!=="bn" && language!=="hi" ? examples.en[suggestions.indexOf(command)] : undefined;
      const followUpLanguage=autoDetect && clarification ? detectedLanguage : null;
      const result=await api<VoiceResult>(demo?"demo/voice/interpret":"voice/interpret",token,"POST",{
        text:demoExample ?? command,language:followUpLanguage ?? commandLanguage,auto_language:autoDetect&&!productChoice&&!followUpLanguage,
        product_choice:productChoice,draft:draft ?? (productMode?{intent:"product"}:undefined),
        translated_audio:translatedAudio,pending_id:pending?.id,request_id:request.current.id,
      },data.shop.id);
      if(!active.current) return;
      const replyLanguage=result.language ?? commandLanguage;
      if(autoDetect) setDetectedLanguage(replyLanguage);
      setTurns(current=>[...current,{speaker:"merchant",text:command,language:replyLanguage},
        {speaker:"assistant",text:result.message,language:replyLanguage}]);
      setText("");setDraft(result.draft);setClarification(result.field);setAction(result.action||null);request.current=null;
      setProductChoices(result.product_choices ?? []);
      if(result.type==="resolved" || result.type==="answer") setProductMode(false);
      if(result.action?.status==="confirmed") onSaved();
      if(fromVoice) void speak(result.message,replyLanguage,false);
    } catch(e) {if(active.current) setError((e as Error).message);}
    finally {if(active.current) setBusy(false);}
  }

  function stop(){
    if(timer.current) clearTimeout(timer.current);
    timer.current=null;
    if(recorder.current?.state==="recording") recorder.current.stop();
    if(speech.current) speech.current.stop();
    setListening(false);
  }

  async function start(){
    if(listening || busy || !ready) return;
    setError("");
    stopAudio();setManualPlayback(false);setAudioBusy(false);setAudioError("");
    if(cloud) {
      try {
        const captured=await navigator.mediaDevices.getUserMedia({audio:true});
        if(!active.current) {captured.getTracks().forEach(track=>track.stop());return;}
        stream.current=captured;
        const capture=new MediaRecorder(captured);
        const chunks:Blob[]=[];
        recorder.current=capture;
        capture.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
        capture.onstop=async()=>{
          stopResources();recorder.current=null;
          if(!active.current) return;
          setListening(false);
          if(!chunks.length){setError("No audio was captured. Try speaking again.");return;}
          const blob=new Blob(chunks,{type:capture.mimeType});
          const form=new FormData();
          form.set("audio",blob,blob.type.includes("mp4")?"command.m4a":"command.webm");
          form.set("language",autoDetect?"auto":pinnedLanguage);
          if(clarification==="payment")form.set("context","payment");
          else {
            if(productMode || draft?.intent==="product")form.set("context","product");
            const items=data.products.slice(0,12);
            const terms=new Set([
              ...productChoices.map(item=>item.name),
              ...items.map(item=>item.name),
              ...items.flatMap(item=>item.aliases.slice(0,2)),
            ]);
            for(const term of terms) form.append("catalog_terms",term);
          }
          setBusy(true);
          try{
            const result=await api<VoiceTranscript>("voice/transcribe",token,"POST",form);
            if(active.current) {
              const detected=autoDetect ? result.detected_language ?? null : null;
              await send(result.text,true,result.translated,detected ?? pinnedLanguage);
            }
          }catch(e){
            if(!active.current) return;
            if(e instanceof ApiError && e.status>=500) {
              setCloudUnavailable(true);
              setError("Cloud transcription is unavailable. Try the microphone again or type your command.");
            } else setError((e as Error).message);
          }
          finally{if(active.current) setBusy(false);}
        };
        capture.start();setListening(true);
        timer.current=setTimeout(()=>{if(capture.state==="recording")capture.stop();},25000);
      } catch {
        stopResources();setError("Could not access the microphone. Check site permissions or type your command.");
      }
      return;
    }
    const browser=window as SpeechWindow;
    const BrowserRecognition=browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if(!BrowserRecognition){
      setError("Speech recognition is unavailable in this browser. Type the command or use dictation in the text field.");
      inputRef.current?.focus();return;
    }
    const recognition=new BrowserRecognition();
    speech.current=recognition;
    recognition.lang=speechLocale(pinnedLanguage);
    recognition.continuous=false;
    recognition.interimResults=false;
    recognition.onresult=e=>{
      const heard=Array.from(e.results).map(result=>result[0]?.transcript||"").join(" ");
      if(active.current) void send(heard,true,false,pinnedLanguage);
    };
    recognition.onerror=e=>{
      if(active.current && e.error!=="aborted") setError("Speech recognition couldn’t complete. Check microphone permissions or type your command.");
    };
    recognition.onend=()=>{speech.current=null;if(active.current)setListening(false);};
    try{recognition.start();setListening(true);}
    catch{speech.current=null;setError("The microphone is unavailable. You can type your command.");}
  }

  function newCommand(){
    setDraft(undefined);setClarification(undefined);setProductChoices([]);setProductMode(false);
    setAction(null);setError("");setText("");request.current=null;
    inputRef.current?.focus();
  }

  async function resolve(choice:"confirm"|"cancel", edit=false) {
    if(!pending || busy) return;
    setError("");setBusy(true);
    try {
      const result=await api<Action>("agent/actions/"+pending.id+"/"+choice,token,"POST",undefined,data.shop.id);
      if(!active.current) return;
      setAction(result);
      setProductMode(false);
      if(edit && result.status==="cancelled" && pending.input) {
        newCommand();setEditing(pending.input);
      }
      if(result.status==="confirmed") onSaved();
    }catch(e){if(active.current)setError((e as Error).message);}
    finally{if(active.current)setBusy(false);}
  }

  function submit(e:FormEvent) {e.preventDefault();void send(text,false,false,detectedLanguage ?? pinnedLanguage);}
  const languageLabel=languages.find(([id])=>id===(detectedLanguage ?? pinnedLanguage))?.[2];
  const inputLabel=cloud && autoDetect && !detectedLanguage ? t("Auto-detect") : languageLabel;
  const product=data.products[0]?.name;
  const samples=productMode?[t("Add product Basmati rice, opening stock 25 kg, cost ₹45, selling price ₹60.")]
    :demo?suggestions.slice(1):[...(product?[stockCommand(language,product)]:[]),suggestions[2]];
  return <div className="voice-panel">
    <div className="voice-context"><span className="icon-chip green"><AudioLines size={20}/></span>
      <div><b>{data.shop.name}</b><small aria-live="polite">{inputLabel} · {cloud?t("Cloud speech"):t("Browser speech")}
        {token&&Boolean(service?.cloud_tts_languages.length)&&` · ${t("AI-generated voice")}`}</small></div>
      {!demo&&<VoiceLanguagePicker value={voiceLanguage} disabled={listening||busy} onChange={next=>{setDetectedLanguage(null);onVoiceLanguage(next);}}/>}
    </div>
    <div className="conversation" ref={feed} aria-live="polite">
      {!turns.length && <div className="welcome-turn"><p>{productMode?t("Say the product name, opening stock, buying cost, and selling price."):t("What would you like to do?")}</p>
        <div className="voice-samples">{samples.map(sample=><button key={sample} onClick={()=>{setText(sample);inputRef.current?.focus();}}>{sample}</button>)}</div></div>}
      {turns.map((turn,i)=><div key={i} className={"bubble "+turn.speaker}><p dir="auto">{turn.text}</p>
        {turn.speaker==="assistant" && <button className="icon-button audio-button" disabled={audioBusy} onClick={()=>void speak(turn.text,turn.language)} aria-label={t("Read response aloud")}><Volume2 size={15}/></button>}</div>)}
    </div>
    <audio ref={audio} className="voice-playback" controls hidden={!manualPlayback} aria-label={t("Read response aloud")} />
    {audioError && <Notice>{t(audioError)}</Notice>}
    {error && <Notice>{t(error)}</Notice>}
    {clarification==="product_id" && <div className="voice-samples">
      {productChoices.map(item=><button type="button" key={item.id} disabled={busy||listening}
        onClick={()=>void send(item.name,false,false,detectedLanguage ?? pinnedLanguage,item.id)}>{item.name}</button>)}
      {onInventory&&<button type="button" onClick={onInventory}>{t("Open inventory")}</button>}
    </div>}
    {pending && <><ActionSummary action={pending}/><div className="dialog-actions">{pending.input&&<button className="secondary" onClick={()=>resolve("cancel",true)} disabled={busy}>{t("Edit details")}</button>}<button className="secondary" onClick={()=>resolve("cancel")} disabled={busy}>{copy.cancel}</button>
      <button className="primary" disabled={busy} onClick={()=>resolve("confirm")}>{copy.confirm}</button></div></>}
    {action?.status==="confirmed" && <div className="success-inline"><Check size={17}/> {t("Saved to your shop records.")}</div>}
    {action?.status==="cancelled" && <p className="form-note">{t("Action cancelled.")}</p>}
    {editing&&token?<EntryForm data={data} token={token} starting={editing.kind} initialAction={editing}
      onSaved={()=>{setTurns(current=>[...current,{speaker:"assistant",text:t("Saved to your shop records."),language}]);onSaved();}}
      onClose={()=>setEditing(null)}/>:
    <form className="voice-input" onSubmit={submit}>
      <button type="button" className={listening?"record-button listening":"record-button"} disabled={busy||!ready}
        onClick={()=>listening?stop():void start()} aria-label={listening?copy.stop:copy.speak}>{listening?<Square size={18}/>:<Mic size={20}/>}</button>
      <input ref={inputRef} dir="auto" value={text} onChange={e=>setText(e.target.value)} maxLength={1000} aria-label={t("Business command")}
        placeholder={listening?copy.listen:busy?copy.processing:copy.input}/>
      <button className="icon-button send-button" type="submit" aria-label={t("Send command")} disabled={!text.trim()||busy||listening}><Send size={18}/></button>
    </form>}
    {!pending&&!editing&&turns.length>0&&<div><button type="button" className="text-button" disabled={busy||listening} onClick={newCommand}>{t("New command")}</button></div>}
    <details className="voice-dictation">
      <summary>{t("Dictate with Wispr Flow")}</summary>
      <p>{t("With Wispr Flow installed, focus the command field and use Flow’s shortcut, keyboard, or bubble. Review the text before sending.")}</p>
      <button type="button" className="text-button" onClick={()=>inputRef.current?.focus()}>{t("Focus command field")}</button>
      <a href="https://docs.wisprflow.ai/articles/2772472373-what-is-flow" target="_blank" rel="noopener noreferrer">{t("Wispr Flow setup")}</a>
    </details>
    {onManualEntry&&!turns.length&&<div><button className="text-button" onClick={onManualEntry} disabled={busy||listening}>{t("Enter manually")}</button></div>}
  </div>;
}

