"use client";

import { useMemo, useState } from "react";
import {
  Film, Upload, WandSparkles, Scissors, Play, Sparkles, Video,
  LoaderCircle, AlertCircle, CheckCircle2, Trash2, Clapperboard,
  AudioLines, Palette, Smartphone, Monitor
} from "lucide-react";

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [clips, setClips] = useState<File[]>([]);
  const [reference, setReference] = useState<File | null>(null);
  const [plan, setPlan] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const totalSize = useMemo(
    () => clips.reduce((sum, file) => sum + file.size, 0),
    [clips]
  );

  function addClips(files: FileList | null) {
    if (!files) return;
    const incoming = Array.from(files).filter((file) => file.type.startsWith("video/"));
    setClips((current) => {
      const combined = [...current];
      for (const file of incoming) {
        if (!combined.some((item) => item.name === file.name && item.size === file.size)) {
          combined.push(file);
        }
      }
      return combined;
    });
    setPlan("");
    setError("");
  }

  async function generateEditingPlan() {
    if (!clips.length || !prompt.trim() || loading) return;
    setLoading(true);
    setError("");
    setPlan("");
    try {
      const clipDetails = clips.map((file, index) =>
        `${index + 1}. ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)`
      ).join("\n");
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `PROJECT: Narrative-style multi-clip video edit.
SOURCE CLIPS (metadata only; footage is not uploaded to Gemini):
${clipDetails}
REFERENCE VIDEO: ${reference ? reference.name + " (metadata only; reference footage is not analysed)" : "None supplied"}
CREATIVE DIRECTION: ${prompt.trim()}
Create a practical, ordered editing blueprint for a narrative edit. Specify story arc, clip order, pacing, cut points to identify, sound design, music beats, transitions, captions, colour grade, effects, and export settings. Do not claim you viewed the footage or reference video. Clearly identify decisions that require a human editor to verify against the actual footage.`,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "AI generation failed. Please try again.");
      }
      setPlan(data.plan || "The AI returned an empty editing plan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#08090b] text-white">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#08090b]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-lg font-black tracking-[0.16em] sm:text-xl">BUTCHER <span className="text-red-500">AI</span></h1>
            <p className="text-[10px] tracking-[0.28em] text-zinc-500">VIDEO STUDIO</p>
          </div>
          <span className="rounded-full border border-red-500/30 bg-red-500/10 px-3 py-1 text-[10px] font-bold tracking-wider text-red-300">NARRATIVE WORKSPACE</span>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-8 max-w-3xl">
          <p className="mb-3 flex items-center gap-2 text-xs font-bold tracking-[0.25em] text-red-400"><Clapperboard size={15}/> STORY-DRIVEN VIDEO EDITING</p>
          <h2 className="text-3xl font-black leading-tight sm:text-5xl">TURN YOUR CLIPS INTO A <span className="text-red-500">STORY.</span></h2>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-zinc-400 sm:text-base">Bring your footage, add a reference edit, and describe the story you want to tell. Build a structured narrative editing blueprint.</p>
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
          <section className="rounded-2xl border border-white/10 bg-[#111316] p-4 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3"><div className="rounded-xl bg-red-500/10 p-2 text-red-400"><Video size={20}/></div><div><h3 className="font-bold">01 / Your footage</h3><p className="text-xs text-zinc-500">Select multiple source clips</p></div></div>
              <span className="text-xs text-zinc-500">{clips.length} selected</span>
            </div>
            <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-700 bg-[#090a0c] p-5 text-center transition hover:border-red-500/70">
              <Upload className="mb-3 text-red-400" size={28}/>
              <span className="text-sm font-semibold">Choose your video clips</span>
              <span className="mt-1 text-xs text-zinc-500">Select more than one video · MP4, MOV, WebM</span>
              <input type="file" multiple accept="video/*" className="hidden" onChange={(event) => { addClips(event.target.files); event.currentTarget.value = ""; }}/>
            </label>
            {clips.length > 0 && <div className="mt-4 space-y-2">
              {clips.map((file, index) => <div key={file.name + file.size + index} className="flex items-center gap-3 rounded-lg border border-white/5 bg-black/30 px-3 py-2">
                <Film size={16} className="shrink-0 text-red-400"/>
                <div className="min-w-0 flex-1"><p className="break-all text-xs font-medium">{file.name}</p><p className="text-[10px] text-zinc-500">{(file.size / 1024 / 1024).toFixed(1)} MB</p></div>
                <button aria-label={`Remove ${file.name}`} onClick={() => setClips((current) => current.filter((_, i) => i !== index))} className="rounded-md p-2 text-zinc-500 hover:bg-white/5 hover:text-red-400"><Trash2 size={15}/></button>
              </div>)}
              <p className="text-right text-[11px] text-zinc-500">Total source size: ${(totalSize / 1024 / 1024).toFixed(1)} MB</p>
            </div>}
            <div className="my-6 border-t border-white/10"/>
            <div className="mb-3 flex items-center gap-3"><div className="rounded-xl bg-white/5 p-2 text-zinc-300"><Play size={18}/></div><div><h3 className="text-sm font-bold">02 / Reference edit <span className="font-normal text-zinc-500">(optional)</span></h3><p className="text-xs text-zinc-500">Add a video whose style you want to take inspiration from</p></div></div>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-zinc-700 bg-[#090a0c] p-4 hover:border-red-500/70">
              <Upload className="shrink-0 text-zinc-400" size={20}/>
              <span className="min-w-0 flex-1 text-xs text-zinc-300">{reference ? reference.name : "Choose reference video"}</span>
              {reference && <button type="button" onClick={(event) => { event.preventDefault(); setReference(null); }} className="text-xs text-red-400">Remove</button>}
              <input type="file" accept="video/*" className="hidden" onChange={(event) => setReference(event.target.files?.[0] || null)}/>
            </label>
            <p className="mt-2 text-[11px] leading-5 text-zinc-500">Reference upload is currently recorded by filename only; the AI does not yet inspect the reference footage.</p>
          </section>

          <section className="rounded-2xl border border-white/10 bg-[#111316] p-4 sm:p-6">
            <div className="mb-4 flex items-center gap-3"><div className="rounded-xl bg-red-500/10 p-2 text-red-400"><WandSparkles size={20}/></div><div><h3 className="font-bold">03 / Creative direction</h3><p className="text-xs text-zinc-500">Describe the narrative you want</p></div></div>
            <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Example: Create a cinematic Gojo narrative edit. Start with a quiet build-up, introduce tension, use dialogue moments to tell the story, then build into the strongest action. Use smooth slow motion, beat-matched cuts, atmospheric sound design, clean transitions and controlled impact effects. Keep it emotional and cinematic, not a random montage." className="min-h-56 w-full resize-y rounded-xl border border-zinc-800 bg-[#090a0c] p-4 text-sm leading-6 outline-none placeholder:text-zinc-600 focus:border-red-500/70"/>
            <p className="mt-3 text-xs text-zinc-500">Describe the opening, story progression, climax, pacing, music and mood.</p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-white/5 bg-black/25 p-3"><AudioLines size={18} className="mb-2 text-red-400"/><p className="text-xs font-semibold">Sound design</p><p className="mt-1 text-[10px] text-zinc-500">Music, dialogue and impacts</p></div>
              <div className="rounded-xl border border-white/5 bg-black/25 p-3"><Palette size={18} className="mb-2 text-red-400"/><p className="text-xs font-semibold">Visual treatment</p><p className="mt-1 text-[10px] text-zinc-500">Colour, motion and transitions</p></div>
            </div>
          </section>
        </div>

        <section className="mt-5 rounded-2xl border border-white/10 bg-[#111316] p-4 sm:p-6">
          <div className="mb-4 flex items-center gap-3"><Scissors className="text-red-400"/><div><h3 className="font-bold">04 / AI narrative blueprint</h3><p className="text-xs text-zinc-500">Your story structure and editing instructions</p></div></div>
          <div className="min-h-44 rounded-xl border border-zinc-800 bg-[#090a0c] p-4 sm:p-5">
            {loading ? <div className="flex min-h-36 flex-col items-center justify-center text-center"><LoaderCircle size={30} className="mb-3 animate-spin text-red-400"/><p className="font-semibold">Building your narrative plan…</p><p className="mt-2 text-xs text-zinc-500">Gemini is structuring the requested edit.</p></div> : plan ? <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-7 text-zinc-200">{plan}</pre> : <div className="flex min-h-36 flex-col items-center justify-center text-center"><Film size={32} className="mb-3 text-zinc-600"/><p className="text-sm font-semibold">Your editing blueprint appears here</p><p className="mt-2 text-xs text-zinc-500">Add clips and describe your story to begin.</p></div>}
          </div>
          {error && <div role="alert" className="mt-4 flex gap-2 rounded-xl border border-red-800/60 bg-red-950/20 p-3 text-sm text-red-300"><AlertCircle size={18} className="shrink-0"/>{error}</div>}
          <button disabled={!clips.length || !prompt.trim() || loading} onClick={generateEditingPlan} className="mt-5 flex w-full items-center justify-center gap-3 rounded-xl bg-red-600 px-4 py-4 text-sm font-black tracking-wide transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40">
            {loading ? <LoaderCircle size={19} className="animate-spin"/> : <Sparkles size={19}/>}
            {loading ? "GENERATING BLUEPRINT…" : "GENERATE NARRATIVE BLUEPRINT"}
            {!loading && <Play size={17}/>}
          </button>
        </section>

        <div className="mt-5 grid gap-3 rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4 text-xs leading-5 text-zinc-400 sm:grid-cols-2">
          <p><strong className="text-amber-300">Current capability:</strong> multiple clip selection and Gemini-generated narrative editing plans. At this stage, only clip names and sizes are sent to Gemini—not the actual video footage.</p>
          <p><strong className="text-amber-300">Not connected yet:</strong> reference-video analysis, automatic timeline editing, rendered preview and MP4 export. Those require the video-processing pipeline to be built.</p>
        </div>

        <footer className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-[11px] text-zinc-600 sm:flex-row">
          <span>BUTCHER AI VIDEO STUDIO · V3</span><span className="flex items-center gap-2"><Smartphone size={14}/> iOS <span className="text-zinc-700">/</span><Monitor size={14}/> Android & desktop</span><span>Acougueiro 🥷🇧🇷</span>
        </footer>
      </section>
    </main>
  );
}
