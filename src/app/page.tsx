"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";
import { Film, Upload, WandSparkles, Scissors, Play, Sparkles, Video, LoaderCircle, AlertCircle, Trash2, Clapperboard, Download, RefreshCw } from "lucide-react";

type FrameSample = { clipIndex: number; label: string; data: string };
type ClipEffect = { clipIndex: number; speed?: number; zoom?: boolean; shake?: boolean; reason?: string };
type EditPlan = { title?: string; storyArc?: string; clipOrder?: number[]; clipEffects?: ClipEffect[]; highlightPicks?: Array<{ clipIndex: number; frameLabel: string; score: number; reason: string }>; notes?: string[]; transitions?: string; colorGrade?: string; soundDesign?: string; exportSettings?: string };
type TrimRange = { start: number; end: number };
type CaptionCue = { id: number; text: string; start: number; end: number };
type EditSnapshot = { order: number[] | null; trims: Record<number, TrimRange>; effects: Record<number, { speed: number; zoom: boolean; shake: boolean }>; titleText: string; captionText: string; transitionStyle: "cut" | "fade" | "crossfade"; captionCues: CaptionCue[]; gradeContrast: number; gradeSaturation: number; gradeBrightness: number };
async function readVideoDuration(file: File): Promise<number> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "metadata";
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Could not read the duration of " + file.name));
    });
    return Number.isFinite(video.duration) ? video.duration : 0;
  } finally {
    URL.revokeObjectURL(url);
    video.removeAttribute("src");
    video.load();
  }
}


function waitFor(target: HTMLVideoElement, event: string) {
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("A video could not be read on this device. Try a smaller MP4 or MOV clip.")), 12000);
    target.addEventListener(event, () => { window.clearTimeout(timer); resolve(); }, { once: true });
    target.addEventListener("error", () => { window.clearTimeout(timer); reject(new Error("One of the selected videos could not be decoded by this browser.")); }, { once: true });
  });
}

async function sampleVideo(file: File, clipIndex: number): Promise<FrameSample[]> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  video.src = url;
  try {
    await waitFor(video, "loadedmetadata");
    if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error("A selected clip has no readable duration.");
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 640 / (video.videoWidth || 640));
    canvas.width = Math.max(2, Math.round((video.videoWidth || 640) * scale));
    canvas.height = Math.max(2, Math.round((video.videoHeight || 360) * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser cannot sample video frames.");
    const samples: FrameSample[] = [];
    for (const [label, fraction] of [["opening", 0.12], ["middle", 0.5], ["ending", 0.88]] as const) {
      video.currentTime = Math.min(Math.max(0, video.duration * fraction), Math.max(0, video.duration - 0.08));
      await waitFor(video, "seeked");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      samples.push({ clipIndex, label, data: canvas.toDataURL("image/jpeg", 0.62).split(",")[1] });
    }
    return samples;
  } finally {
    URL.revokeObjectURL(url);
    video.removeAttribute("src");
    video.load();
  }
}

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [clips, setClips] = useState<File[]>([]);
  const [reference, setReference] = useState<File | null>(null);
  const [plan, setPlan] = useState<EditPlan | null>(null);
  const [planText, setPlanText] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [ffmpegReady, setFfmpegReady] = useState(false);
  const [progress, setProgress] = useState(0);
  const [exportResolution, setExportResolution] = useState<"720p" | "1080p" | "1440p" | "2160p">("1080p");
  const [exportFps, setExportFps] = useState<30 | 60>(30);
  const [gradeContrast, setGradeContrast] = useState(1.06);
  const [gradeSaturation, setGradeSaturation] = useState(1.12);
  const [gradeBrightness, setGradeBrightness] = useState(0.01);
  const [captionStyle, setCaptionStyle] = useState<"classic" | "neon" | "minimal">("classic");
  const [voiceEnhance, setVoiceEnhance] = useState(false);
  const [karaokeCaptions, setKaraokeCaptions] = useState(false);
  const [translationLanguage, setTranslationLanguage] = useState("English");
  const [translatingCaptions, setTranslatingCaptions] = useState(false);
  const [sceneCuts, setSceneCuts] = useState<Record<number, number[]>>({});
  const [detectingScenes, setDetectingScenes] = useState<number | null>(null);
  const [exportAspect, setExportAspect] = useState<"landscape" | "vertical" | "square">("landscape");
  const [previewUrl, setPreviewUrl] = useState("");
  const [downloadUrl, setDownloadUrl] = useState("");
  const [manualEffects, setManualEffects] = useState<Record<number, { speed: number; zoom: boolean; shake: boolean }>>({});
  const [manualOrder, setManualOrder] = useState<number[] | null>(null);
  const [clipDurations, setClipDurations] = useState<number[]>([]);
  const [trimRanges, setTrimRanges] = useState<Record<number, TrimRange>>({});
  const [music, setMusic] = useState<File | null>(null);
  const [ambience, setAmbience] = useState<File | null>(null);
  const [ambienceVolume, setAmbienceVolume] = useState(0.25);
  const [musicOffset, setMusicOffset] = useState(0);
  const [ambienceOffset, setAmbienceOffset] = useState(0);
  const [speechAudio, setSpeechAudio] = useState<File | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [trackOrder, setTrackOrder] = useState<Array<"video" | "music" | "ambience" | "captions">>(["video", "music", "ambience", "captions"]);
  const [draggedTrack, setDraggedTrack] = useState<"video" | "music" | "ambience" | "captions" | null>(null);
  const [beatInfo, setBeatInfo] = useState<{ bpm: number; beats: number; times: number[] } | null>(null);
  const [musicWaveform, setMusicWaveform] = useState<number[]>([]);
  const [versions, setVersions] = useState<Array<{ savedAt: string; prompt: string; order: number[]; trims: Record<number, TrimRange>; effects: Record<number, { speed: number; zoom: boolean; shake: boolean }>; titleText: string; transitionStyle: "cut" | "fade" | "crossfade" }>>([]);
  const [draggedClip, setDraggedClip] = useState<number | null>(null);
  const [frameBlendSlowMo, setFrameBlendSlowMo] = useState(true);
  const [captionCues, setCaptionCues] = useState<CaptionCue[]>([]);
  const [activePreviewIndex, setActivePreviewIndex] = useState(0);
  const [clipPreviewUrls, setClipPreviewUrls] = useState<string[]>([]);
  useEffect(() => {
    const urls = clips.map(file => URL.createObjectURL(file));
    setClipPreviewUrls(urls);
    setActivePreviewIndex(index => Math.min(index, Math.max(0, urls.length - 1)));
    return () => urls.forEach(url => URL.revokeObjectURL(url));
  }, [clips]);
  const [cueText, setCueText] = useState("");
  const [cueStart, setCueStart] = useState("0");
  const [cueEnd, setCueEnd] = useState("2");
  const [transitionStyle, setTransitionStyle] = useState<"cut" | "fade" | "crossfade">("cut");
  const [titleText, setTitleText] = useState("");
  const [captionText, setCaptionText] = useState("");
  const [musicVolume, setMusicVolume] = useState(0.75);
  const [analysingMusic, setAnalysingMusic] = useState(false);
  const ffmpegRef = useRef<FFmpeg | null>(null);
  const historyRef = useRef<EditSnapshot[]>([]);
  const historyIndexRef = useRef(-1);
  const applyingHistoryRef = useRef(false);
  const totalSize = useMemo(() => clips.reduce((sum, file) => sum + file.size, 0), [clips]);
  useEffect(() => { try { const saved = localStorage.getItem("butcher-studio-versions"); if (saved) setVersions(JSON.parse(saved)); } catch { /* Ignore invalid local history. */ } }, []);
  useEffect(() => {
    if (applyingHistoryRef.current) { applyingHistoryRef.current = false; return; }
    const snapshot: EditSnapshot = { order: manualOrder, trims: { ...trimRanges }, effects: { ...manualEffects }, titleText, captionText, transitionStyle, captionCues: [...captionCues], gradeContrast, gradeSaturation, gradeBrightness };
    const next = historyRef.current.slice(0, historyIndexRef.current + 1); next.push(snapshot);
    if (next.length > 30) next.shift();
    historyRef.current = next; historyIndexRef.current = next.length - 1;
  }, [manualOrder, trimRanges, manualEffects, titleText, captionText, transitionStyle, captionCues, gradeContrast, gradeSaturation, gradeBrightness]);

  async function addClips(files: FileList | null) {
    if (!files) return;
    const incoming = Array.from(files).filter(file => file.type.startsWith("video/"));
    const next = [...clips];
    for (const file of incoming) if (!next.some(item => item.name === file.name && item.size === file.size)) next.push(file);
    const selected = next.slice(0, 6);
    setClips(selected);
    setPlan(null); setPlanText(""); setPreviewUrl(""); setDownloadUrl(""); setError(""); setManualOrder(null); setManualEffects({});
    try {
      const durations = await Promise.all(selected.map(file => readVideoDuration(file)));
      setClipDurations(durations);
      setTrimRanges(Object.fromEntries(durations.map((duration, index) => [index, { start: 0, end: duration }])));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read clip durations.");
    }
  }

  function removeClipAt(index: number) {
    const nextClips = clips.filter((_, i) => i !== index);
    setClips(nextClips);
    setClipDurations(current => current.filter((_, i) => i !== index));
    const remap = <T,>(source: Record<number, T>) => Object.fromEntries(
      Object.entries(source).flatMap(([key, value]) => {
        const oldIndex = Number(key);
        if (oldIndex === index) return [];
        return [[oldIndex > index ? oldIndex - 1 : oldIndex, value]];
      })
    );
    setTrimRanges(current => remap(current));
    setManualEffects(current => remap(current));
    setManualOrder(current => (current ?? plan?.clipOrder ?? clips.map((_, i) => i))
      .filter(item => item !== index).map(item => item > index ? item - 1 : item));
    setPlan(null); setPlanText(""); setPreviewUrl(""); setDownloadUrl("");
  }

  function splitClip(index: number, atTime?: number) {
    const current = trimRanges[index] ?? { start: 0, end: clipDurations[index] || 0 };
    const midpoint = atTime === undefined ? current.start + (current.end - current.start) / 2 : Math.min(current.end - 0.1, Math.max(current.start + 0.1, atTime));
    if (current.end - current.start < 0.4) {
      setError("This clip needs at least 0.4 seconds before it can be split.");
      return;
    }
    const insertAt = index + 1;
    const shiftIndex = (value: number) => value >= insertAt ? value + 1 : value;
    const nextClips = [...clips];
    nextClips.splice(insertAt, 0, clips[index]);
    setClips(nextClips);
    setClipDurations(currentDurations => {
      const next = [...currentDurations]; next.splice(insertAt, 0, currentDurations[index]); return next;
    });
    setTrimRanges(currentRanges => {
      const shifted: Record<number, TrimRange> = {};
      Object.entries(currentRanges).forEach(([key, value]) => { const old = Number(key); shifted[shiftIndex(old)] = value; });
      shifted[index] = { start: current.start, end: midpoint };
      shifted[insertAt] = { start: midpoint, end: current.end };
      return shifted;
    });
    setManualEffects(currentEffects => {
      const shifted: Record<number, { speed: number; zoom: boolean; shake: boolean }> = {};
      Object.entries(currentEffects).forEach(([key, value]) => { shifted[shiftIndex(Number(key))] = value; });
      if (currentEffects[index]) shifted[insertAt] = { ...currentEffects[index] };
      return shifted;
    });
    const baseOrder = manualOrder ?? plan?.clipOrder ?? clips.map((_, i) => i);
    const shiftedOrder = baseOrder.map(shiftIndex);
    const position = shiftedOrder.indexOf(index);
    shiftedOrder.splice(position < 0 ? shiftedOrder.length : position + 1, 0, insertAt);
    setManualOrder(shiftedOrder);
    setPlan(currentPlan => currentPlan ? {
      ...currentPlan,
      clipOrder: (currentPlan.clipOrder ?? clips.map((_, i) => i)).map(shiftIndex),
      clipEffects: currentPlan.clipEffects?.map(effect => ({ ...effect, clipIndex: shiftIndex(effect.clipIndex) }))
    } : null);
    setPreviewUrl(""); setDownloadUrl(""); setError("");
  }

  function moveClip(index: number, direction: -1 | 1) {
    const order = [...(manualOrder ?? plan?.clipOrder ?? clips.map((_, i) => i))];
    const position = order.indexOf(index);
    const target = position + direction;
    if (position < 0 || target < 0 || target >= order.length) return;
    [order[position], order[target]] = [order[target], order[position]];
    setManualOrder(order);
  }

  async function generateEditingPlan() {
    if (!clips.length || !prompt.trim() || loading) return;
    if (clips.length > 6) { setError("Please select no more than 6 clips for this mobile-friendly first version."); return; }
    setLoading(true); setError(""); setStatus("Reading real frames from your clips…"); setPlan(null); setPlanText("");
    try {
      const clipFrames = await Promise.all(clips.map((file, index) => sampleVideo(file, index)));
      let referenceFrames: FrameSample[] = [];
      if (reference) referenceFrames = (await sampleVideo(reference, -1)).map(frame => ({ ...frame, label: "reference-" + frame.label }));
      setStatus("Sending sampled frames to Gemini for visual analysis…");
      const response = await fetch("/api/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          clips: clips.map((file, index) => ({ index, name: file.name, size: file.size })),
          frames: [...clipFrames.flat(), ...referenceFrames]
        })
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Gemini analysis failed.");
      const editPlan: EditPlan = data.editPlan || { clipOrder: clips.map((_, index) => index) };
      setPlan(editPlan);
      setPlanText(data.plan || "Gemini analysed the supplied frames.");
      setStatus("Gemini built your edit plan. Starting the automatic video render…");
      await renderVideo(editPlan);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not analyse these videos.");
      setStatus("");
    } finally { setLoading(false); }
  }

  async function analyseSoundtrack() {
    if (!music || analysingMusic) return;
    setAnalysingMusic(true); setError(""); setBeatInfo(null);
    let audioContext: AudioContext | null = null;
    try {
      const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) throw new Error("This browser does not support soundtrack analysis.");
      audioContext = new AudioContextClass();
      const buffer = await audioContext.decodeAudioData(await music.arrayBuffer());
      const channel = buffer.getChannelData(0);
      const waveformBins = 72;
      const waveform = Array.from({ length: waveformBins }, (_, bin) => {
        const start = Math.floor(bin * channel.length / waveformBins);
        const end = Math.max(start + 1, Math.floor((bin + 1) * channel.length / waveformBins));
        let energy = 0; for (let i = start; i < end; i++) energy += channel[i] * channel[i];
        return Math.sqrt(energy / Math.max(1, end - start));
      });
      const maxWave = Math.max(0.001, ...waveform);
      setMusicWaveform(waveform.map(value => value / maxWave));
      const sampleRate = buffer.sampleRate;
      const windowSize = 1024;
      const energies: number[] = [];
      for (let start = 0; start < channel.length; start += windowSize) {
        let sum = 0;
        const end = Math.min(channel.length, start + windowSize);
        for (let i = start; i < end; i++) sum += channel[i] * channel[i];
        energies.push(Math.sqrt(sum / Math.max(1, end - start)));
      }
      const smoothed = energies.map((value, i) => (value + (energies[i - 1] || value) + (energies[i - 2] || value)) / 3);
      const mean = smoothed.reduce((a, b) => a + b, 0) / Math.max(1, smoothed.length);
      const peaks: number[] = [];
      let lastPeak = -1;
      for (let i = 2; i < smoothed.length - 2; i++) {
        if (smoothed[i] > mean * 1.22 && smoothed[i] >= smoothed[i - 1] && smoothed[i] > smoothed[i + 1]) {
          const seconds = i * windowSize / sampleRate;
          if (seconds - lastPeak > 0.28) { peaks.push(seconds); lastPeak = seconds; }
        }
      }
      const intervals: number[] = [];
      for (let i = 1; i < peaks.length; i++) {
        const interval = peaks[i] - peaks[i - 1];
        if (interval >= 0.3 && interval <= 1.2) intervals.push(interval);
      }
      if (intervals.length < 4) throw new Error("Not enough clear rhythmic peaks were found. Try a music track with a stronger, steadier beat.");
      const bpmValues = intervals.map(interval => 60 / interval).map(value => value < 80 ? value * 2 : value > 160 ? value / 2 : value);
      const sorted = bpmValues.sort((a, b) => a - b);
      const bpm = Math.round(sorted[Math.floor(sorted.length / 2)]);
      setBeatInfo({ bpm, beats: peaks.length, times: peaks });
      setStatus("Estimated soundtrack tempo: " + bpm + " BPM. The soundtrack will be included in the MP4.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not analyse this soundtrack.");
    } finally {
      if (audioContext && audioContext.state !== "closed") await audioContext.close();
      setAnalysingMusic(false);
    }
  }

  function snapTrimsToBeats() {
    if (!beatInfo?.times.length) { setError("Detect the soundtrack beat first."); return; }
    setTrimRanges(current => {
      const next = { ...current };
      Object.keys(next).forEach(key => {
        const index = Number(key); const range = next[index];
        const nearest = (value: number) => beatInfo.times.reduce((best, time) => Math.abs(time - value) < Math.abs(best - value) ? time : best, beatInfo.times[0]);
        const start = Math.max(0, nearest(range.start)); const end = nearest(range.end);
        if (end > start + 0.1) next[index] = { start, end };
      });
      return next;
    });
    setStatus("Trim points snapped to nearest detected beat peaks.");
  }
  function applyHistorySnapshot(snapshot: EditSnapshot) {
    applyingHistoryRef.current = true;
    setManualOrder(snapshot.order); setTrimRanges(snapshot.trims); setManualEffects(snapshot.effects); setTitleText(snapshot.titleText); setCaptionText(snapshot.captionText); setTransitionStyle(snapshot.transitionStyle); setCaptionCues(snapshot.captionCues); setGradeContrast(snapshot.gradeContrast); setGradeSaturation(snapshot.gradeSaturation); setGradeBrightness(snapshot.gradeBrightness); setPreviewUrl(""); setDownloadUrl("");
  }
  function undoEdit() { if (historyIndexRef.current <= 0) return; historyIndexRef.current -= 1; applyHistorySnapshot(historyRef.current[historyIndexRef.current]); }
  function redoEdit() { if (historyIndexRef.current >= historyRef.current.length - 1) return; historyIndexRef.current += 1; applyHistorySnapshot(historyRef.current[historyIndexRef.current]); }

  function saveVersion() {
    const next = [{ savedAt: new Date().toLocaleString(), prompt, order: manualOrder ?? plan?.clipOrder ?? clips.map((_, i) => i), trims: { ...trimRanges }, effects: { ...manualEffects }, titleText, transitionStyle }, ...versions].slice(0, 8);
    setVersions(next);
    try { localStorage.setItem("butcher-studio-versions", JSON.stringify(next)); } catch { setError("Could not save version in browser storage."); }
  }
  function restoreVersion(v: (typeof versions)[number]) {
    setPrompt(v.prompt); setManualOrder(v.order); setTrimRanges(v.trims); setManualEffects(v.effects); setTitleText(v.titleText); setTransitionStyle(v.transitionStyle); setPreviewUrl(""); setDownloadUrl("");
    setStatus("Saved edit version restored.");
  }
  function exportProjectSettings() {
    const project = { schemaVersion: 1, prompt, order: manualOrder ?? plan?.clipOrder ?? clips.map((_, i) => i), trims: trimRanges, effects: manualEffects, titleText, captionText, transitionStyle, exportResolution, exportAspect, exportFps, gradeContrast, gradeSaturation, gradeBrightness, captionStyle, voiceEnhance, captionCues };
    const url = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "butcher-studio-project.json"; anchor.click(); URL.revokeObjectURL(url);
    setStatus("Project settings exported. Re-select the original media files when reopening this project.");
  }

  async function importProjectSettings(file: File | undefined) {
    if (!file) return;
    try {
      const project = JSON.parse(await file.text());
      if (project.schemaVersion !== 1) throw new Error("Unsupported project file version.");
      setPrompt(typeof project.prompt === "string" ? project.prompt : "");
      if (Array.isArray(project.order)) setManualOrder(project.order.filter((n: unknown) => Number.isInteger(n)));
      if (project.trims && typeof project.trims === "object") setTrimRanges(project.trims);
      if (project.effects && typeof project.effects === "object") setManualEffects(project.effects);
      setTitleText(typeof project.titleText === "string" ? project.titleText : "");
      setCaptionText(typeof project.captionText === "string" ? project.captionText : "");
      if (["cut", "fade", "crossfade"].includes(project.transitionStyle)) setTransitionStyle(project.transitionStyle);
      if (["720p", "1080p", "1440p", "2160p"].includes(project.exportResolution)) setExportResolution(project.exportResolution);
      if (["landscape", "vertical", "square"].includes(project.exportAspect)) setExportAspect(project.exportAspect);
      if ([30, 60].includes(project.exportFps)) setExportFps(project.exportFps);
      if (Number.isFinite(project.gradeContrast)) setGradeContrast(project.gradeContrast);
      if (Number.isFinite(project.gradeSaturation)) setGradeSaturation(project.gradeSaturation);
      if (Number.isFinite(project.gradeBrightness)) setGradeBrightness(project.gradeBrightness);
      if (["classic", "neon", "minimal"].includes(project.captionStyle)) setCaptionStyle(project.captionStyle);
      setVoiceEnhance(project.voiceEnhance === true);
      if (Array.isArray(project.captionCues)) setCaptionCues(project.captionCues.filter((cue: any) => cue && typeof cue.text === "string" && Number.isFinite(cue.start) && Number.isFinite(cue.end)));
      setPreviewUrl(""); setDownloadUrl("");
      setStatus("Project settings imported. Re-select your original clips and audio to render.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not read that project file."); }
  }

  async function translateCaptions() {
    if (!captionCues.length || translatingCaptions) return;
    setTranslatingCaptions(true); setError("");
    try {
      const response = await fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ language: translationLanguage, cues: captionCues.map(({text}) => text) }) });
      const data = await response.json();
      if (!response.ok || !data.success || !Array.isArray(data.translations) || data.translations.length !== captionCues.length) throw new Error(data.error || "Caption translation failed.");
      setCaptionCues(current => current.map((cue, index) => ({ ...cue, text: String(data.translations[index]).slice(0, 120) })));
      setStatus("Translated captions to " + translationLanguage + ". Review them before export.");
    } catch (err) { setError(err instanceof Error ? err.message : "Caption translation failed."); }
    finally { setTranslatingCaptions(false); }
  }

  function addCaptionCue() {
    const start = Math.max(0, Number(cueStart) || 0);
    const end = Math.max(start + 0.1, Number(cueEnd) || start + 0.1);
    if (!cueText.trim()) return;
    setCaptionCues(current => [...current, { id: Date.now(), text: cueText.trim().slice(0, 120), start, end }].sort((a,b) => a.start - b.start));
    setCueText("");
  }

  async function transcribeSpeech() {
    if (!speechAudio || transcribing) return;
    setTranscribing(true); setError(""); setStatus("Gemini is transcribing speech and aligning caption timestamps…");
    try {
      const form = new FormData();
      form.append("audio", speechAudio);
      const response = await fetch("/api/transcribe", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Speech transcription failed.");
      const segments = Array.isArray(data.segments) ? data.segments : [];
      if (!segments.length) throw new Error("No clear speech was detected in that audio.");
      const cues = segments.map((segment: {text:string;start:number;end:number}, index: number) => ({
        id: Date.now() + index,
        text: String(segment.text).slice(0, 120),
        start: Math.max(0, Number(segment.start) || 0),
        end: Math.max((Number(segment.start) || 0) + 0.1, Number(segment.end) || 0.1)
      }));
      setCaptionCues(current => [...current, ...cues].sort((a,b) => a.start - b.start));
      setStatus("Added " + cues.length + " timed speech captions. Review and edit them before export.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speech transcription failed.");
      setStatus("");
    } finally { setTranscribing(false); }
  }

  async function detectScenesForClip(index: number) {
    const file = clips[index];
    if (!file || detectingScenes !== null) return;
    setDetectingScenes(index); setError(""); setSceneCuts(current => ({ ...current, [index]: [] }));
    const url = URL.createObjectURL(file);
    const video = document.createElement("video"); video.preload = "auto"; video.muted = true; video.playsInline = true; video.src = url;
    try {
      await waitFor(video, "loadedmetadata");
      const canvas = document.createElement("canvas"); canvas.width = 96; canvas.height = 54;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Scene detection is unavailable in this browser.");
      let previous: Uint8ClampedArray | null = null; let lastCut = 0; const cuts: number[] = [];
      const duration = Math.min(video.duration, 180);
      for (let time = 0.5; time < duration; time += 0.5) {
        video.currentTime = time; await waitFor(video, "seeked"); ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        if (previous) {
          let difference = 0; let count = 0;
          for (let p = 0; p < pixels.length; p += 16) { difference += Math.abs(pixels[p] - previous[p]) + Math.abs(pixels[p + 1] - previous[p + 1]) + Math.abs(pixels[p + 2] - previous[p + 2]); count += 3; }
          const score = difference / Math.max(1, count);
          if (score > 42 && time - lastCut >= 1.25) { cuts.push(Number(time.toFixed(2))); lastCut = time; }
        }
        previous = new Uint8ClampedArray(pixels);
      }
      setSceneCuts(current => ({ ...current, [index]: cuts }));
      setStatus(cuts.length ? "Detected " + cuts.length + " possible scene changes in " + file.name + "." : "No strong scene changes detected in " + file.name + ".");
    } catch (err) { setError(err instanceof Error ? err.message : "Scene detection failed."); }
    finally { URL.revokeObjectURL(url); video.removeAttribute("src"); video.load(); setDetectingScenes(null); }
  }

  function reorderDraggedTrack(target: "video" | "music" | "ambience" | "captions") {
    if (!draggedTrack || draggedTrack === target) return;
    setTrackOrder(current => {
      const next = [...current];
      const from = next.indexOf(draggedTrack);
      const to = next.indexOf(target);
      if (from < 0 || to < 0) return current;
      next.splice(to, 0, next.splice(from, 1)[0]);
      return next;
    });
    setDraggedTrack(null);
  }

  function reorderDraggedClip(targetIndex: number) {
    if (draggedClip === null || draggedClip === targetIndex) return;
    const order = [...(manualOrder ?? plan?.clipOrder ?? clips.map((_, i) => i))];
    const from = order.indexOf(draggedClip); const to = order.indexOf(targetIndex);
    if (from < 0 || to < 0) return;
    order.splice(to, 0, order.splice(from, 1)[0]); setManualOrder(order); setDraggedClip(null); setPreviewUrl(""); setDownloadUrl("");
  }

  async function loadRenderer() {
    if (ffmpegReady) return;
    setRendering(true); setError(""); setStatus("Loading the video engine (about 31 MB)…");
    try {
      const ffmpeg = new FFmpeg();
      ffmpeg.on("progress", ({ progress: value }) => setProgress(Math.max(0, Math.min(99, Math.round(value * 100)))));
      const base = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd";
      await ffmpeg.load({
        coreURL: await toBlobURL(base + "/ffmpeg-core.js", "text/javascript"),
        wasmURL: await toBlobURL(base + "/ffmpeg-core.wasm", "application/wasm")
      });
      ffmpegRef.current = ffmpeg; setFfmpegReady(true); setStatus("Video engine loaded. Ready to render.");
    } catch (err) {
      setError("The video engine could not load. Check your connection and try again. " + (err instanceof Error ? err.message : ""));
      setStatus("");
    } finally { setRendering(false); }
  }

  async function renderVideo(planOverride?: EditPlan) {
    const activePlan = planOverride ?? plan;
    if (!clips.length || !activePlan || rendering) return;
    if (totalSize + (music?.size || 0) + (ambience?.size || 0) > 120 * 1024 * 1024) { setError("For this phone-friendly version, keep your clips and soundtrack combined under 120 MB."); return; }
    setRendering(true); setError(""); setProgress(0); setStatus("Preparing your edit…");
    const baseSize = exportResolution === "2160p" ? 2160 : exportResolution === "1440p" ? 1440 : exportResolution === "1080p" ? 1080 : 720;
    const outputWidth = exportAspect === "vertical" ? baseSize : exportAspect === "square" ? baseSize : Math.round(baseSize * 16 / 9);
    const outputHeight = exportAspect === "vertical" ? Math.round(baseSize * 16 / 9) : baseSize;
    try {
      if (!ffmpegRef.current) await loadRenderer();
      const ffmpeg = ffmpegRef.current;
      if (!ffmpeg) throw new Error("Video engine is not ready. Tap Load video engine and try again.");
      const order = manualOrder ?? (Array.isArray(activePlan.clipOrder) ? activePlan.clipOrder.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < clips.length) : clips.map((_, i) => i));
      const uniqueOrder = [...new Set(order)];
      for (let i = 0; i < clips.length; i++) await ffmpeg.writeFile("source_" + i + ".bin", await fetchFile(clips[i]));
      const list: string[] = [];
      for (let position = 0; position < uniqueOrder.length; position++) {
        const sourceIndex = uniqueOrder[position];
        const input = "source_" + sourceIndex + ".bin";
        const output = "part_" + position + ".mp4";
        const aiEffect = activePlan.clipEffects?.find(item => item.clipIndex === sourceIndex);
        const manual = manualEffects[sourceIndex];
        const effect = { ...aiEffect, ...manual };
        const speed = effect?.speed === 0.5 || effect?.speed === 0.65 || effect?.speed === 0.75 ? effect.speed : 1;
        const trim = trimRanges[sourceIndex] ?? { start: 0, end: clipDurations[sourceIndex] || 0 };
        const trimStart = Math.max(0, Math.min(trim.start, Math.max(0, (clipDurations[sourceIndex] || trim.end) - 0.1)));
        const trimEnd = Math.max(trimStart + 0.1, Math.min(trim.end, clipDurations[sourceIndex] || trim.end));
        const sourceDuration = Math.max(0.1, trimEnd - trimStart);
        const pts = (1 / speed).toFixed(5);
        const baseScale = effect?.shake
          ? `scale=${outputWidth + 102}:${outputHeight + 58}:force_original_aspect_ratio=increase,crop=${outputWidth}:${outputHeight}:x='(iw-ow)/2+10*sin(t*42)':y='(ih-oh)/2+10*cos(t*37)'`
          : `scale=${outputWidth}:${outputHeight}:force_original_aspect_ratio=increase,crop=${outputWidth}:${outputHeight}`;
        const motionZoom = effect?.zoom
          ? `,zoompan=z='min(zoom+0.0012,1.07)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${outputWidth}x${outputHeight}:fps=${exportFps}`
          : ",fps=" + exportFps;
        const fadeFilters = transitionStyle === "fade" ? ",fade=t=in:st=0:d=0.18,fade=t=out:st=" + Math.max(0, sourceDuration / speed - 0.18).toFixed(3) + ":d=0.18" : "";
        const slowMotionBlend = speed < 1 && frameBlendSlowMo ? ",tblend=all_mode=average" : "";
        const videoFilter = "setpts=" + pts + "*PTS" + slowMotionBlend + "," + baseScale + motionZoom + `,setsar=1,eq=contrast=${gradeContrast}:saturation=${gradeSaturation}:brightness=${gradeBrightness}` + (transitionStyle === "crossfade" ? "" : fadeFilters);
        setStatus("Applying " + (speed < 1 ? Math.round(speed * 100) + "% speed slow motion" : "normal speed") + " to clip " + (position + 1) + " of " + uniqueOrder.length + "…");
        const args = ["-ss", trimStart.toFixed(3), "-i", input, "-t", sourceDuration.toFixed(3), "-map", "0:v:0", "-map", "0:a:0?", "-vf", videoFilter];
        if (speed < 1 || voiceEnhance) {
          const audioFilters: string[] = [];
          if (speed < 1) audioFilters.push("atempo=" + speed);
          if (voiceEnhance) audioFilters.push("highpass=f=80", "lowpass=f=12000", "afftdn=nf=-25");
          args.push("-af", audioFilters.join(","));
        }
        args.push("-r", String(exportFps), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "27", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", output);
        await ffmpeg.exec(args);
        list.push("file '" + output + "'");
      }
      setStatus("Joining the AI-selected clip order into your MP4…");
      if (transitionStyle === "crossfade" && uniqueOrder.length > 1) {
        const transitionSeconds = 0.25;
        const durations = uniqueOrder.map(sourceIndex => {
          const trim = trimRanges[sourceIndex] ?? { start: 0, end: clipDurations[sourceIndex] || 0 };
          const speed = manualEffects[sourceIndex]?.speed ?? activePlan.clipEffects?.find(item => item.clipIndex === sourceIndex)?.speed ?? 1;
          const safeSpeed = speed === 0.5 || speed === 0.65 || speed === 0.75 ? speed : 1;
          return Math.max(0.1, (trim.end - trim.start) / safeSpeed);
        });
        const inputs: string[] = [];
        uniqueOrder.forEach((_, index) => inputs.push("-i", "part_" + index + ".mp4"));
        const filters: string[] = [];
        let previous = "[0:v]";
        let timelineEnd = durations[0];
        for (let index = 1; index < uniqueOrder.length; index++) {
          const output = index === uniqueOrder.length - 1 ? "[vout]" : "[vx" + index + "]";
          const offset = Math.max(0, timelineEnd - transitionSeconds);
          filters.push(previous + "[" + index + ":v]xfade=transition=fade:duration=" + transitionSeconds + ":offset=" + offset.toFixed(3) + output);
          previous = output;
          timelineEnd += durations[index] - transitionSeconds;
        }
        await ffmpeg.exec([...inputs, "-filter_complex", filters.join(";"), "-map", "[vout]", "-r", String(exportFps), "-an", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "27", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "butcher-final.mp4"]);
      } else {
        await ffmpeg.writeFile("edit_list.txt", new TextEncoder().encode(list.join("\n")));
        await ffmpeg.exec(["-f", "concat", "-safe", "0", "-i", "edit_list.txt", "-c", "copy", "-movflags", "+faststart", "butcher-final.mp4"]);
      }
      let currentOutput = "butcher-final.mp4";
      if (music || ambience) {
        setStatus("Mixing soundtrack and ambience audio lanes…");
        const inputs = ["-i", "butcher-final.mp4"];
        const filters = ["[0:a]volume=0.85[original]"];
        let nextInput = 1;
        const labels = ["[original]"];
        if (music) {
          await ffmpeg.writeFile("butcher-music.bin", await fetchFile(music));
          inputs.push("-itsoffset", String(musicOffset), "-stream_loop", "-1", "-i", "butcher-music.bin");
          filters.push("[1:a]volume=" + String(musicVolume) + "[music]");
          labels.push("[music]"); nextInput++;
        }
        if (ambience) {
          await ffmpeg.writeFile("butcher-ambience.bin", await fetchFile(ambience));
          inputs.push("-itsoffset", String(ambienceOffset), "-stream_loop", "-1", "-i", "butcher-ambience.bin");
          filters.push("[" + nextInput + ":a]volume=" + String(ambienceVolume) + "[ambience]");
          labels.push("[ambience]"); nextInput++;
        }
        filters.push(labels.join("") + "amix=inputs=" + nextInput + ":duration=first:dropout_transition=2[aout]");
        await ffmpeg.exec([...inputs, "-filter_complex", filters.join(";"), "-map", "0:v:0", "-map", "[aout]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", "butcher-with-audio-lanes.mp4"]);
        currentOutput = "butcher-with-audio-lanes.mp4";
      }
      if (titleText.trim() || captionText.trim() || captionCues.length) {
        setStatus("Rendering title, caption and timed caption overlays…");
        const makeOverlay = async (name: string, draw: (ctx: CanvasRenderingContext2D) => void) => {
          const canvas = document.createElement("canvas");
          canvas.width = outputWidth; canvas.height = outputHeight;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Could not create the text overlay.");
          draw(ctx);
          const png = await new Promise<Uint8Array>((resolve, reject) => canvas.toBlob(async blob => {
            if (!blob) { reject(new Error("Could not encode the text overlay.")); return; }
            resolve(new Uint8Array(await blob.arrayBuffer()));
          }, "image/png"));
          await ffmpeg.writeFile(name, png);
        };
        const drawLines = (ctx: CanvasRenderingContext2D, value: string, y: number, font: string, maxWidth: number, lineHeight: number) => {
          const words = value.trim().split(/\s+/).filter(Boolean);
          const lines: string[] = []; let line = "";
          ctx.font = font;
          for (const word of words) {
            const test = line ? line + " " + word : word;
            if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; } else line = test;
          }
          if (line) lines.push(line);
          lines.slice(0, 3).forEach((item, i) => {
            ctx.lineWidth = captionStyle === "minimal" ? 0 : 5;
            ctx.strokeStyle = captionStyle === "neon" ? "rgba(30,10,70,0.95)" : "rgba(0,0,0,0.85)";
            ctx.fillStyle = captionStyle === "neon" ? "#a5f3fc" : "#ffffff";
            ctx.textAlign = "center"; ctx.strokeText(item, outputWidth / 2, y + i * lineHeight, maxWidth); ctx.fillText(item, outputWidth / 2, y + i * lineHeight, maxWidth);
          });
        };
        const overlayInputs: string[] = [];
        const overlayFilters: string[] = [];
        let previous = "[0:v]";
        let inputIndex = 1;
        if (titleText.trim() || captionText.trim()) {
          await makeOverlay("butcher-text.png", ctx => {
            if (titleText.trim()) drawLines(ctx, titleText, 92 * (outputHeight / 720), `bold ${48 * (outputHeight / 720)}px Arial`, outputWidth * 0.84, 58 * (outputHeight / 720));
            if (captionText.trim()) drawLines(ctx, captionText, 620 * (outputHeight / 720), `bold ${34 * (outputHeight / 720)}px Arial`, outputWidth * 0.84, 44 * (outputHeight / 720));
          });
          overlayInputs.push("-i", "butcher-text.png");
          const next = "[v" + inputIndex + "]";
          overlayFilters.push(previous + "[" + inputIndex + ":v]overlay=0:0:format=auto" + next);
          previous = next; inputIndex++;
        }
        for (let cueIndex = 0; cueIndex < captionCues.length; cueIndex++) {
          const cue = captionCues[cueIndex];
          const words = cue.text.trim().split(/\s+/).filter(Boolean);
          const useKaraoke = karaokeCaptions && words.length > 1 && words.length <= 12;
          const overlayCount = useKaraoke ? words.length : 1;
          for (let wordIndex = 0; wordIndex < overlayCount; wordIndex++) {
            const fileName = "butcher-cue-" + cueIndex + "-" + wordIndex + ".png";
            await makeOverlay(fileName, ctx => {
              if (!useKaraoke) { drawLines(ctx, cue.text, 625 * (outputHeight / 720), "bold " + (38 * (outputHeight / 720)) + "px Arial", outputWidth * 0.84, 48 * (outputHeight / 720)); return; }
              const fontSize = 34 * (outputHeight / 720); ctx.font = "bold " + fontSize + "px Arial"; ctx.textAlign = "left";
              const gap = 9 * (outputHeight / 720); const widths = words.map(word => ctx.measureText(word).width);
              const totalWidth = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, words.length - 1);
              let x = (outputWidth - totalWidth) / 2; const y = 625 * (outputHeight / 720);
              words.forEach((word, index) => { ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,0.9)"; ctx.fillStyle = index === wordIndex ? "#facc15" : "#ffffff"; ctx.strokeText(word, x, y); ctx.fillText(word, x, y); x += widths[index] + gap; });
            });
            overlayInputs.push("-i", fileName);
            const next = "[v" + inputIndex + "]";
            const duration = Math.max(0.1, cue.end - cue.start);
            const start = useKaraoke ? cue.start + duration * wordIndex / overlayCount : cue.start;
            const end = useKaraoke ? cue.start + duration * (wordIndex + 1) / overlayCount : cue.end;
            const enable = "between(t," + Math.max(0, start).toFixed(3) + "," + Math.max(start + 0.05, end).toFixed(3) + ")";
            overlayFilters.push(previous + "[" + inputIndex + ":v]overlay=0:0:format=auto:enable='" + enable + "'" + next);
            previous = next; inputIndex++;
          }
        }
        const finalLabel = previous;
        const graph = overlayFilters.join(";");
        await ffmpeg.exec(["-i", currentOutput, ...overlayInputs, "-filter_complex", graph, "-map", finalLabel, "-map", "0:a?", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "27", "-c:a", "copy", "-movflags", "+faststart", "butcher-texted.mp4"]);
        currentOutput = "butcher-texted.mp4";
      }
      const result = await ffmpeg.readFile(currentOutput);
      const blob = new Blob([new Uint8Array(result as Uint8Array)], { type: "video/mp4" });
      const url = URL.createObjectURL(blob);
      setPreviewUrl(url); setDownloadUrl(url); setProgress(100); setStatus("MP4 render complete. Preview or save your edit.");
    } catch (err) {
      setError("Rendering failed on this browser. Try fewer or smaller clips. " + (err instanceof Error ? err.message : ""));
      setStatus("");
    } finally { setRendering(false); }
  }

  return (
    <main className="min-h-screen bg-[#08090b] text-white">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#08090b]/95 backdrop-blur"><div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6"><a href="#" className="block"><h1 className="text-lg font-black tracking-[0.16em] sm:text-xl">BUTCHER <span className="text-red-500">AI</span></h1><p className="text-[10px] tracking-[0.28em] text-zinc-500">VIDEO STUDIO</p></a><nav className="flex items-center gap-2"><a href="#features" className="hidden rounded-lg px-3 py-2 text-xs text-zinc-400 hover:text-white sm:inline-flex">Features</a><a href="#studio" className="rounded-lg bg-red-600 px-4 py-2 text-[10px] font-black tracking-wider text-white transition hover:bg-red-500">OPEN STUDIO ↗</a></nav></div></header>
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
        <section className="relative mb-10 overflow-hidden rounded-3xl border border-red-500/20 bg-[radial-gradient(ellipse_at_78%_15%,rgba(153,27,27,.24),transparent_38%),linear-gradient(135deg,#151619,#090a0c_65%)] px-5 py-10 sm:px-10 sm:py-16"><div className="pointer-events-none absolute -right-12 -top-16 h-64 w-64 rounded-full border border-red-500/10"/><div className="relative max-w-3xl"><p className="mb-4 inline-flex items-center gap-2 rounded-full border border-red-500/30 bg-red-500/10 px-3 py-2 text-[10px] font-black tracking-[0.2em] text-red-300"><Clapperboard size={14}/> YOUR STORY. YOUR CUT. YOUR STYLE.</p><h2 className="text-4xl font-black leading-[1.04] tracking-tight sm:text-6xl">MAKE EVERY CLIP<br/> <span className="text-red-500">MEAN SOMETHING.</span></h2><p className="mt-5 max-w-2xl text-sm leading-7 text-zinc-300 sm:text-base">Turn raw footage into a cinematic edit. Let Gemini study your clips, shape the narrative, then fine-tune the cut and render your video right in the browser.</p><div className="mt-7 flex flex-wrap items-center gap-3"><a href="#studio" className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-6 py-3.5 text-xs font-black tracking-wider text-white shadow-lg shadow-red-950/40 transition hover:-translate-y-0.5 hover:bg-red-500">START CREATING <span>↗</span></a><a href="#features" className="rounded-xl border border-white/15 px-5 py-3.5 text-xs font-bold text-zinc-300 transition hover:border-red-500/40 hover:text-white">EXPLORE FEATURES</a></div><div className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-[10px] font-bold tracking-wider text-zinc-500"><span>✦ GEMINI STORY PLANNING</span><span>✦ MANUAL EDIT CONTROLS</span><span>✦ 720P / 1080P EXPORT</span></div></div></section><div id="features" className="mb-5 grid gap-3 sm:grid-cols-3"><div className="rounded-xl border border-white/10 bg-[#101216] p-4"><p className="text-xs font-black text-white">01 · AI NARRATIVE</p><p className="mt-2 text-xs leading-5 text-zinc-500">Analyse sampled footage and get a suggested story arc and clip order.</p></div><div className="rounded-xl border border-white/10 bg-[#101216] p-4"><p className="text-xs font-black text-white">02 · CREATIVE CONTROL</p><p className="mt-2 text-xs leading-5 text-zinc-500">Trim, reorder, slow down, add zoom, shake, titles, captions and audio.</p></div><div className="rounded-xl border border-white/10 bg-[#101216] p-4"><p className="text-xs font-black text-white">03 · LOCAL EXPORT</p><p className="mt-2 text-xs leading-5 text-zinc-500">Render an MP4 in your browser with selectable 720p or 1080p output.</p></div></div>
        <section id="studio" className="studio-workspace mb-7 overflow-hidden rounded-2xl border border-white/10 bg-[#101216] shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-red-500 shadow-[0_0_12px_#ef4444]"/><span className="text-xs font-bold tracking-[0.18em] text-zinc-300">BUTCHER EDITOR</span><span className="rounded-md border border-white/10 px-2 py-1 text-[9px] text-zinc-500">V3 WORKSPACE</span></div>
            <div className="flex items-center gap-2 text-[10px] text-zinc-500"><span>16:9</span><span>·</span><span>Browser rendering</span><span>·</span><span>Autosave versions</span></div>
          </div>
          <div className="grid gap-0 xl:grid-cols-[minmax(0,1fr)_250px]">
            <div className="min-w-0 border-b border-white/10 p-3 sm:p-4 xl:border-b-0 xl:border-r">
              <div className="mb-3 flex items-center justify-between"><span className="text-[10px] font-bold tracking-[0.18em] text-zinc-400">CINEMATIC PREVIEW</span><span className="text-[10px] text-zinc-600">{clips.length ? "SOURCE MONITOR" : "AWAITING FOOTAGE"}</span></div>
              <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[radial-gradient(ellipse_at_center,#25282d_0%,#090a0c_72%)]">
                {clips.length > 0 && clipPreviewUrls[activePreviewIndex] ? <video key={clipPreviewUrls[activePreviewIndex]} src={clipPreviewUrls[activePreviewIndex]} controls playsInline className="h-full w-full bg-black object-contain"/> : <div className="px-5 text-center"><div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-red-500/20 bg-red-500/10 text-red-400"><Clapperboard size={26}/></div><p className="text-sm font-semibold text-zinc-300">Your story starts here</p><p className="mt-1 text-xs text-zinc-600">Upload footage below to preview your first clip.</p></div>}
              </div>
              {clips.length > 0 && <div className="mt-3 flex gap-2 overflow-x-auto pb-1">{clips.map((file,index) => <button key={file.name+file.size+index} onClick={() => setActivePreviewIndex(index)} className={`min-w-0 max-w-44 flex-1 rounded-lg border px-3 py-2 text-left transition ${activePreviewIndex===index ? "border-red-500/60 bg-red-500/10" : "border-white/10 bg-black/20 hover:border-white/25"}`}><span className="block text-[9px] font-bold text-red-300">CLIP {String(index+1).padStart(2,"0")}</span><span className="mt-1 block truncate text-[10px] text-zinc-300">{file.name}</span></button>)}</div>}
            </div>
            <aside className="p-4">
              <p className="mb-3 text-[10px] font-bold tracking-[0.18em] text-zinc-400">PROJECT MONITOR</p>
              <div className="space-y-2">
                <div className="rounded-lg border border-white/10 bg-black/20 p-3"><p className="text-[9px] text-zinc-500">MEDIA ASSETS</p><p className="mt-1 text-xl font-black">{clips.length}<span className="ml-1 text-[10px] font-medium text-zinc-500">/ 6 clips</span></p></div>
                <div className="rounded-lg border border-white/10 bg-black/20 p-3"><p className="text-[9px] text-zinc-500">SOURCE FOOTAGE</p><p className="mt-1 text-sm font-bold">{(totalSize/1024/1024).toFixed(1)} MB</p></div>
                <div className="rounded-lg border border-white/10 bg-black/20 p-3"><p className="text-[9px] text-zinc-500">AI STATUS</p><p className="mt-1 flex items-center gap-2 text-xs font-semibold text-zinc-300"><span className={`h-2 w-2 rounded-full ${plan ? "bg-emerald-400" : loading ? "animate-pulse bg-amber-400" : "bg-zinc-600"}`}/>{plan ? "Edit blueprint ready" : loading ? "Analysing footage" : "Ready for direction"}</p></div>
                <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-3"><p className="text-[9px] font-bold tracking-wider text-red-300">AI CREATIVE DESK</p><p className="mt-1 text-[11px] leading-5 text-zinc-400">Describe the mood, pacing and story. Gemini studies sampled frames and builds an edit blueprint.</p></div>
              </div>
            </aside>
          </div>
          <div className="border-t border-white/10 p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><span className="text-[10px] font-bold tracking-[0.18em] text-zinc-400">INDEPENDENT MULTI-TRACK TIMELINE</span><span className="text-[9px] text-zinc-600">DRAG TRACK LABELS TO REORDER LANES</span></div>
            <div className="space-y-2">{trackOrder.map(track => {
              const labels = { video: "VIDEO 01", music: "MUSIC 01", ambience: "AUDIO 02", captions: "TEXT 01" };
              const colors = { video: "border-red-500/20 bg-red-500/10 text-red-200", music: "border-emerald-500/20 bg-emerald-500/10 text-emerald-200", ambience: "border-sky-500/20 bg-sky-500/10 text-sky-200", captions: "border-violet-500/20 bg-violet-500/5 text-violet-200" };
              return <div key={track} draggable onDragStart={() => setDraggedTrack(track)} onDragOver={e => e.preventDefault()} onDrop={() => reorderDraggedTrack(track)} onDragEnd={() => setDraggedTrack(null)} className="grid grid-cols-[74px_minmax(0,1fr)] items-center gap-2">
                <span className="cursor-grab text-[9px] font-bold text-zinc-300" title="Drag to reorder track">⠿ {labels[track]}</span>
                <div className={`flex min-h-9 min-w-0 flex-wrap items-center gap-1 overflow-hidden rounded-md border px-2 py-1 ${colors[track]}`}>
                  {track === "video" && ((manualOrder ?? plan?.clipOrder ?? clips.map((_,i)=>i)).map((idx,pos)=><button key={idx} onClick={()=>setActivePreviewIndex(idx)} className="min-w-0 flex-1 truncate rounded bg-black/20 px-2 py-1 text-[9px]" title="Select clip">{pos+1}. {clips[idx]?.name || "Clip"}</button>))}
                  {track === "music" && <span className="truncate text-[9px]">{music?.name || "Add soundtrack below"} · starts {musicOffset.toFixed(1)}s</span>}
                  {track === "ambience" && <span className="truncate text-[9px]">{ambience?.name || "Add ambience below"} · starts {ambienceOffset.toFixed(1)}s</span>}
                  {track === "captions" && (captionCues.length ? captionCues.map(cue=><span key={cue.id} className="rounded bg-black/20 px-2 py-1 text-[9px]">{cue.start.toFixed(1)}–{cue.end.toFixed(1)}s · {cue.text}</span>) : <span className="text-[9px]">Timed captions appear here</span>)}
                </div>
              </div>;
            })}</div>
          </div>
        </section>
        <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
          <section className="rounded-2xl border border-white/10 bg-[#111316] p-4 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="rounded-xl bg-red-500/10 p-2 text-red-400"><Video size={20}/></div><div><h3 className="font-bold">01 / Your footage</h3><p className="text-xs text-zinc-500">Up to 6 clips · timeline order, trim and tune effects manually</p></div></div><span className="text-xs text-zinc-500">{clips.length} selected</span></div>
            <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-700 bg-[#090a0c] p-5 text-center hover:border-red-500/70"><Upload className="mb-3 text-red-400" size={28}/><span className="text-sm font-semibold">Choose your video clips</span><span className="mt-1 text-xs text-zinc-500">Select multiple videos · MP4, MOV, WebM</span><input type="file" multiple accept="video/*" className="hidden" onChange={event => { addClips(event.target.files); event.currentTarget.value = ""; }}/></label>
            {clips.length > 0 && <div className="mt-4 space-y-2">{clips.map((file, index) => <div key={file.name + file.size + index} draggable onDragStart={() => setDraggedClip(index)} onDragOver={e => e.preventDefault()} onDrop={() => reorderDraggedClip(index)} className="rounded-xl border border-white/10 bg-black/30 p-3"><div className="flex items-center gap-3"><Film size={16} className="shrink-0 text-red-400"/><div className="min-w-0 flex-1"><p className="break-all text-xs font-medium">{index + 1}. {file.name}</p><p className="text-[10px] text-zinc-500">{(file.size / 1024 / 1024).toFixed(1)} MB · Manual controls</p></div><div className="flex gap-1"><button disabled={index === 0} onClick={() => moveClip(index, -1)} className="rounded-md px-2 py-1 text-xs text-zinc-400 disabled:opacity-20">↑</button><button disabled={index === clips.length - 1} onClick={() => moveClip(index, 1)} className="rounded-md px-2 py-1 text-xs text-zinc-400 disabled:opacity-20">↓</button><button onClick={() => void detectScenesForClip(index)} disabled={detectingScenes !== null} className="rounded-md border border-sky-500/30 px-2 py-1 text-[10px] text-sky-200 disabled:opacity-40">{detectingScenes === index ? "SCANNING…" : "SCENES"}</button><button onClick={() => splitClip(index)} className="rounded-md border border-zinc-700 px-2 py-1 text-[10px] text-zinc-300 hover:border-red-500/50">SPLIT</button><button onClick={() => removeClipAt(index)} className="rounded-md p-2 text-zinc-500 hover:text-red-400"><Trash2 size={15}/></button></div></div>{sceneCuts[index] && <div className="mt-2 rounded-lg border border-sky-500/20 bg-sky-500/5 p-2"><p className="text-[10px] font-bold text-sky-200">POSSIBLE SCENE CUTS · {sceneCuts[index].length}</p>{sceneCuts[index].length > 0 ? <div className="mt-1 flex flex-wrap gap-1">{sceneCuts[index].slice(0,8).map((time,cutIndex)=><button key={time} onClick={()=>splitClip(index,time)} className="rounded bg-sky-500/10 px-2 py-1 text-[9px] text-sky-100">Split at {time.toFixed(1)}s</button>)}</div> : <p className="mt-1 text-[9px] text-zinc-500">No strong cut points found.</p>}</div>}<div className="mt-3 grid grid-cols-2 gap-2"><label className="text-[10px] text-zinc-500">TRIM IN (SECONDS)<input type="number" min="0" max={Math.max(0, (clipDurations[index] || 0) - 0.1)} step="0.1" value={(trimRanges[index]?.start ?? 0).toFixed(1)} onChange={e => { const start = Math.max(0, Number(e.target.value) || 0); setTrimRanges(current => ({...current, [index]: {start, end: Math.max(start + 0.1, current[index]?.end ?? clipDurations[index] ?? start + 0.1)}})); }} className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#111316] p-2 text-xs text-white"/></label><label className="text-[10px] text-zinc-500">TRIM OUT (SECONDS)<input type="number" min="0.1" max={clipDurations[index] || undefined} step="0.1" value={(trimRanges[index]?.end ?? clipDurations[index] ?? 0).toFixed(1)} onChange={e => { const end = Math.max(0.1, Number(e.target.value) || 0.1); setTrimRanges(current => ({...current, [index]: {start: Math.min(current[index]?.start ?? 0, end - 0.1), end}})); }} className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#111316] p-2 text-xs text-white"/></label></div><div className="mt-3 grid grid-cols-2 gap-2"><label className="text-[10px] text-zinc-500">SPEED<select value={manualEffects[index]?.speed ?? (plan?.clipEffects?.find(e => e.clipIndex === index)?.speed ?? 1)} onChange={e => setManualEffects(current => ({...current, [index]: {...(current[index] ?? {speed: 1, zoom: false, shake: false}), speed: Number(e.target.value)}}))} className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#111316] p-2 text-xs text-white"><option value={1}>Normal</option><option value={0.75}>75% slow motion</option><option value={0.65}>65% slow motion</option><option value={0.5}>50% slow motion</option></select></label><div className="flex flex-col justify-end gap-2 text-xs"><label className="flex items-center gap-2 text-zinc-300"><input type="checkbox" checked={manualEffects[index]?.zoom ?? !!plan?.clipEffects?.find(e => e.clipIndex === index)?.zoom} onChange={e => setManualEffects(current => ({...current, [index]: {...(current[index] ?? {speed: 1, zoom: false, shake: false}), zoom: e.target.checked}}))}/> Cinematic zoom</label><label className="flex items-center gap-2 text-zinc-300"><input type="checkbox" checked={manualEffects[index]?.shake ?? false} onChange={e => setManualEffects(current => ({...current, [index]: {...(current[index] ?? {speed: 1, zoom: false, shake: false}), shake: e.target.checked}}))}/> Impact shake</label></div></div></div>)}<div className="mt-4 rounded-xl border border-red-500/20 bg-[#090a0c] p-3"><div className="mb-3 flex items-center justify-between"><span className="text-[10px] font-bold tracking-[0.2em] text-red-300">VIDEO TRACK · EDIT TIMELINE</span><span className="text-[10px] text-zinc-500">Trim each source before export</span></div><div className="flex min-h-14 gap-1 overflow-x-auto rounded-lg bg-black/40 p-2">{(manualOrder ?? (plan?.clipOrder ?? clips.map((_, i) => i))).map((sourceIndex, position) => <div key={sourceIndex} draggable onDragStart={() => setDraggedClip(sourceIndex)} onDragOver={e => e.preventDefault()} onDrop={() => reorderDraggedClip(sourceIndex)} onDragEnd={() => setDraggedClip(null)} className="flex min-w-24 flex-1 cursor-grab flex-col justify-center rounded-md border border-red-500/30 bg-red-500/10 px-2 py-2"><span className="truncate text-[10px] font-bold text-red-200">{position + 1}. {clips[sourceIndex]?.name || "Clip"}</span><span className="mt-1 text-[9px] text-zinc-400">{Math.max(0, ((trimRanges[sourceIndex]?.end ?? clipDurations[sourceIndex] ?? 0) - (trimRanges[sourceIndex]?.start ?? 0))).toFixed(1)} sec</span></div>)}</div></div><p className="text-right text-[11px] text-zinc-500">Combined size: {(totalSize / 1024 / 1024).toFixed(1)} MB</p></div>}
            <div className="my-6 border-t border-white/10"/><h3 className="mb-2 text-sm font-bold">02 / Soundtrack & beat analysis</h3><label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-zinc-700 bg-[#090a0c] p-4 hover:border-red-500/70"><Upload size={20} className="text-red-400"/><span className="min-w-0 flex-1 text-xs text-zinc-300">{music ? music.name : "Add your music / soundtrack"}</span><input type="file" accept="audio/*" className="hidden" onChange={event => { setMusic(event.target.files?.[0] || null); setBeatInfo(null); setMusicWaveform([]); }}/></label>{music && <div className="mt-2 flex flex-wrap items-center gap-3"><button onClick={analyseSoundtrack} disabled={analysingMusic} className="rounded-lg border border-red-500/40 px-3 py-2 text-xs font-bold text-red-300 disabled:opacity-40">{analysingMusic ? "ANALYSING…" : "DETECT BEAT / BPM"}</button><button onClick={() => { setMusic(null); setBeatInfo(null); }} className="text-xs text-zinc-500">Remove soundtrack</button>{beatInfo && <span className="text-xs text-emerald-300">{beatInfo.bpm} BPM · {beatInfo.beats} beat peaks found</span>}</div>}{musicWaveform.length > 0 && <div className="mt-3 flex h-16 items-center gap-px overflow-hidden rounded-lg bg-black/40 px-2">{musicWaveform.map((value,index)=><span key={index} className="min-w-[2px] flex-1 rounded-full bg-emerald-400/80" style={{height: Math.max(4, value * 52) + "px"}}/>)}</div>}<label className="mt-3 block text-[10px] text-zinc-500">MUSIC START OFFSET · {musicOffset.toFixed(1)}s<input type="number" min="0" max="600" step="0.1" value={musicOffset} onChange={e => setMusicOffset(Math.max(0, Number(e.target.value) || 0))} className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#090a0c] p-2 text-xs text-white"/></label><label className="mt-3 block text-[10px] text-zinc-500">SOUNDTRACK VOLUME · {Math.round(musicVolume * 100)}%<input type="range" min="0" max="1" step="0.05" value={musicVolume} onChange={e => setMusicVolume(Number(e.target.value))} className="mt-2 w-full accent-red-500"/></label><button onClick={snapTrimsToBeats} disabled={!beatInfo} className="mt-2 rounded-lg border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300 disabled:opacity-30">SNAP TRIM POINTS TO DETECTED BEATS</button><p className="mt-2 text-[11px] text-zinc-500">Aligns each source trim point to the nearest detected beat peak. Review trims before export.</p>
            <div className="my-6 border-t border-white/10"/><h3 className="mb-3 text-sm font-bold">03 / Edit versions</h3><div className="rounded-xl border border-white/10 bg-black/20 p-3"><div className="flex flex-wrap gap-2"><button onClick={undoEdit} disabled={historyIndexRef.current <= 0} className="rounded-lg border border-white/15 px-3 py-2 text-[10px] text-zinc-300 disabled:opacity-30">UNDO</button><button onClick={redoEdit} disabled={historyIndexRef.current >= historyRef.current.length - 1} className="rounded-lg border border-white/15 px-3 py-2 text-[10px] text-zinc-300 disabled:opacity-30">REDO</button><button onClick={saveVersion} className="rounded-lg border border-red-500/40 px-3 py-2 text-xs text-red-300">SAVE CURRENT VERSION</button></div><div className="mt-3 flex flex-wrap gap-2"><button onClick={exportProjectSettings} className="rounded-lg border border-white/15 px-3 py-2 text-[10px] text-zinc-300">EXPORT PROJECT SETTINGS</button><label className="cursor-pointer rounded-lg border border-white/15 px-3 py-2 text-[10px] text-zinc-300">IMPORT PROJECT SETTINGS<input type="file" accept="application/json,.json" className="hidden" onChange={e => { void importProjectSettings(e.target.files?.[0]); e.currentTarget.value = ""; }}/></label></div>{versions.map((v,i) => <div key={v.savedAt+i} className="mt-2 flex items-center justify-between gap-2 text-[11px]"><span className="text-zinc-400">Version {versions.length-i} · {v.savedAt}</span><button onClick={() => restoreVersion(v)} className="text-emerald-300">Restore</button></div>)}</div><div className="my-6 border-t border-white/10"/><h3 className="mb-3 text-sm font-bold">04 / Additional audio lane</h3><label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-zinc-700 bg-[#090a0c] p-3"><Upload size={18} className="text-red-400"/><span className="flex-1 text-xs text-zinc-300">{ambience ? ambience.name : "Add ambience / second audio track"}</span><input type="file" accept="audio/*" className="hidden" onChange={e => setAmbience(e.target.files?.[0] || null)}/></label>{ambience && <div className="mt-2"><label className="mb-2 block text-[10px] text-zinc-500">AMBIENCE START OFFSET · {ambienceOffset.toFixed(1)}s<input type="number" min="0" max="600" step="0.1" value={ambienceOffset} onChange={e => setAmbienceOffset(Math.max(0, Number(e.target.value) || 0))} className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#090a0c] p-2 text-xs text-white"/></label><label className="text-[10px] text-zinc-500">AMBIENCE VOLUME · {Math.round(ambienceVolume*100)}%<input type="range" min="0" max="1" step="0.05" value={ambienceVolume} onChange={e => setAmbienceVolume(Number(e.target.value))} className="mt-1 w-full accent-red-500"/></label><button onClick={() => setAmbience(null)} className="mt-1 text-xs text-zinc-500">Remove ambience lane</button></div>}<div className="my-6 border-t border-white/10"/><h3 className="mb-3 text-sm font-bold">05 / Timeline finishing</h3><div className="mb-4 rounded-xl border border-white/10 bg-black/20 p-3"><p className="mb-3 text-[10px] font-bold tracking-widest text-red-300">COLOUR GRADING</p><label className="mb-2 block text-[10px] text-zinc-400">CONTRAST · {gradeContrast.toFixed(2)}<input type="range" min="0.8" max="1.4" step="0.01" value={gradeContrast} onChange={e => setGradeContrast(Number(e.target.value))} className="mt-1 w-full accent-red-500"/></label><label className="mb-2 block text-[10px] text-zinc-400">SATURATION · {gradeSaturation.toFixed(2)}<input type="range" min="0.5" max="1.6" step="0.01" value={gradeSaturation} onChange={e => setGradeSaturation(Number(e.target.value))} className="mt-1 w-full accent-red-500"/></label><label className="block text-[10px] text-zinc-400">BRIGHTNESS · {gradeBrightness.toFixed(2)}<input type="range" min="-0.15" max="0.15" step="0.01" value={gradeBrightness} onChange={e => setGradeBrightness(Number(e.target.value))} className="mt-1 w-full accent-red-500"/></label></div><div className="mb-4 rounded-xl border border-white/10 bg-black/20 p-3"><p className="mb-2 text-[10px] font-bold tracking-widest text-red-300">CAPTION STYLE</p><select value={captionStyle} onChange={e => setCaptionStyle(e.target.value as "classic" | "neon" | "minimal")} className="w-full rounded-lg border border-zinc-700 bg-[#090a0c] p-3 text-xs text-white"><option value="classic">Classic bold with outline</option><option value="neon">Neon cyan</option><option value="minimal">Minimal clean text</option></select><label className="mt-3 flex items-center gap-2 text-xs text-zinc-300"><input type="checkbox" checked={voiceEnhance} onChange={e => setVoiceEnhance(e.target.checked)} className="accent-red-500"/> Voice cleanup (high/low-pass + FFmpeg noise reduction)</label><label className="mt-2 flex items-center gap-2 text-xs text-zinc-300"><input type="checkbox" checked={karaokeCaptions} onChange={e => setKaraokeCaptions(e.target.checked)} className="accent-red-500"/> Word-by-word karaoke highlight</label></div>
            <label className="mb-3 flex items-center gap-2 text-xs text-zinc-300"><input type="checkbox" checked={frameBlendSlowMo} onChange={e => setFrameBlendSlowMo(e.target.checked)} className="accent-red-500"/> Frame blending for smoother slow motion (uses extra phone processing)</label><label className="mb-3 block text-[10px] text-zinc-500">CLIP TRANSITION<select value={transitionStyle} onChange={e => setTransitionStyle(e.target.value as "cut" | "fade" | "crossfade")} className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#090a0c] p-3 text-xs text-white"><option value="cut">Clean cuts</option><option value="fade">Fade through black · 0.18s</option><option value="crossfade">Soft cinematic crossfade · 0.25s</option></select></label>
            <div className="grid gap-3 sm:grid-cols-2"><label className="text-[10px] text-zinc-500">TITLE OVERLAY<input value={titleText} maxLength={80} onChange={e => setTitleText(e.target.value)} placeholder="Your opening title" className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#090a0c] p-3 text-xs text-white"/></label><label className="text-[10px] text-zinc-500">CAPTION OVERLAY<input value={captionText} maxLength={120} onChange={e => setCaptionText(e.target.value)} placeholder="A short on-screen caption" className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#090a0c] p-3 text-xs text-white"/></label></div>
            <div className="mt-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3"><p className="mb-2 text-[10px] font-bold tracking-widest text-emerald-300">AUTOMATIC SPEECH-TO-CAPTIONS</p><label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-zinc-700 bg-[#090a0c] p-3"><Upload size={17} className="text-emerald-300"/><span className="min-w-0 flex-1 truncate text-xs text-zinc-300">{speechAudio ? speechAudio.name : "Choose dialogue / voice audio to transcribe"}</span><input type="file" accept="audio/*" className="hidden" onChange={e => setSpeechAudio(e.target.files?.[0] || null)}/></label><div className="mt-2 flex flex-wrap items-center gap-2"><button onClick={transcribeSpeech} disabled={!speechAudio || transcribing} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">{transcribing ? "TRANSCRIBING…" : "GENERATE TIMED CAPTIONS"}</button>{speechAudio && <button onClick={() => setSpeechAudio(null)} className="text-xs text-zinc-500">Clear audio</button>}<span className="text-[10px] text-zinc-500">Gemini · original language · timestamps · 18 MB max</span></div></div><div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3"><p className="mb-2 text-[10px] font-bold tracking-widest text-red-300">TIMED CAPTION CUES</p><div className="mb-3 flex gap-2"><input value={translationLanguage} onChange={e => setTranslationLanguage(e.target.value)} placeholder="Translate to language" className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-[#090a0c] p-2 text-xs text-white"/><button onClick={translateCaptions} disabled={!captionCues.length || translatingCaptions} className="rounded-lg bg-violet-700 px-3 py-2 text-[10px] font-bold disabled:opacity-40">{translatingCaptions ? "TRANSLATING…" : "TRANSLATE"}</button></div><div className="grid grid-cols-2 gap-2"><label className="text-[10px] text-zinc-500">START SEC<input type="number" min="0" step="0.1" value={cueStart} onChange={e => setCueStart(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#090a0c] p-2 text-xs text-white"/></label><label className="text-[10px] text-zinc-500">END SEC<input type="number" min="0.1" step="0.1" value={cueEnd} onChange={e => setCueEnd(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#090a0c] p-2 text-xs text-white"/></label></div><input value={cueText} onChange={e => setCueText(e.target.value)} maxLength={120} placeholder="Caption for this time range" className="mt-2 w-full rounded-lg border border-zinc-700 bg-[#090a0c] p-2 text-xs text-white"/><button onClick={addCaptionCue} className="mt-2 rounded-lg border border-red-500/40 px-3 py-2 text-xs text-red-300">ADD CAPTION CUE</button>{captionCues.map(cue => <div key={cue.id} className="mt-2 flex items-center gap-2 rounded-lg bg-white/5 p-2 text-[11px]"><span className="min-w-0 flex-1">{cue.start}s–{cue.end}s · {cue.text}</span><button onClick={() => setCaptionCues(current => current.filter(item => item.id !== cue.id))} className="text-red-300">Remove</button></div>)}</div><p className="mt-2 text-[11px] text-zinc-500">Automatic captions are generated from the selected dialogue audio; review and edit every cue before export.</p>
            <div className="my-6 border-t border-white/10"/><h3 className="mb-2 text-sm font-bold">04 / Reference edit <span className="font-normal text-zinc-500">(optional)</span></h3><label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-zinc-700 bg-[#090a0c] p-4 hover:border-red-500/70"><Upload size={20} className="text-zinc-400"/><span className="min-w-0 flex-1 text-xs text-zinc-300">{reference ? reference.name : "Choose a reference video"}</span>{reference && <button type="button" onClick={event => { event.preventDefault(); setReference(null); }} className="text-xs text-red-400">Remove</button>}<input type="file" accept="video/*" className="hidden" onChange={event => setReference(event.target.files?.[0] || null)}/></label><p className="mt-2 text-[11px] text-zinc-500">Gemini receives three sampled frames from the reference, not the complete reference video.</p>
          </section>
          <section className="rounded-2xl border border-white/10 bg-[#111316] p-4 sm:p-6"><div className="mb-4 flex items-center gap-3"><div className="rounded-xl bg-red-500/10 p-2 text-red-400"><WandSparkles size={20}/></div><div><h3 className="font-bold">05 / Creative direction</h3><p className="text-xs text-zinc-500">Describe the narrative edit</p></div></div><textarea value={prompt} onChange={event => setPrompt(event.target.value)} placeholder="Example: Make a cinematic Gojo story edit. Begin with a quiet emotional build-up, introduce tension, then move into the strongest action moments. Use deliberate pacing, smooth slow motion ideas, beat-matched cuts, atmospheric sound design and a clean cinematic colour grade." className="min-h-56 w-full resize-y rounded-xl border border-zinc-800 bg-[#090a0c] p-4 text-sm leading-6 outline-none placeholder:text-zinc-600 focus:border-red-500/70"/><p className="mt-3 text-xs text-zinc-500">Gemini builds the edit plan, then the video engine applies it and exports an MP4 automatically.</p><button disabled={!clips.length || !prompt.trim() || loading} onClick={generateEditingPlan} className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl bg-red-600 px-4 py-4 text-sm font-black tracking-wide hover:bg-red-500 disabled:opacity-40">{loading ? <LoaderCircle size={19} className="animate-spin"/> : <Sparkles size={19}/>} {loading ? "ANALYSING & RENDERING…" : "AI AUTO EDIT · GENERATE VIDEO"} </button></section>
        </div>
        <section className="mt-5 rounded-2xl border border-white/10 bg-[#111316] p-4 sm:p-6"><div className="mb-4 flex items-center gap-3"><Scissors className="text-red-400"/><div><h3 className="font-bold">06 / AI narrative blueprint</h3><p className="text-xs text-zinc-500">Visual analysis and suggested story order</p></div></div><div className="min-h-32 rounded-xl border border-zinc-800 bg-[#090a0c] p-4">{loading ? <div className="flex min-h-24 flex-col items-center justify-center text-center"><LoaderCircle size={28} className="mb-3 animate-spin text-red-400"/><p className="text-sm">{status}</p></div> : plan ? <div className="space-y-3 text-sm text-zinc-200"><p className="font-bold text-white">{plan.title || "Your narrative edit plan"}</p>{plan.storyArc && <p className="leading-6 text-zinc-300">{plan.storyArc}</p>}<p className="text-xs font-semibold uppercase tracking-wider text-red-300">Suggested clip order</p><p>{(plan.clipOrder || clips.map((_, i) => i)).map(i => clips[i]?.name || ("Clip " + (i + 1))).join(" → ")}</p>{plan.highlightPicks && plan.highlightPicks.length > 0 && <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3"><p className="mb-2 text-xs font-semibold uppercase tracking-wider text-amber-300">AI visual highlight picks · frame-based suggestions</p>{plan.highlightPicks.map((pick, i) => <p key={i} className="text-xs text-zinc-300">Clip {pick.clipIndex + 1} · {pick.frameLabel} · {pick.score}/10 — {pick.reason}</p>)}</div>}{plan.clipEffects && <div className="space-y-2 rounded-lg border border-white/5 bg-white/[0.03] p-3"><p className="text-xs font-semibold uppercase tracking-wider text-red-300">Executable clip treatments</p>{plan.clipEffects.map(effect => <p key={effect.clipIndex} className="text-xs text-zinc-300"><b>{clips[effect.clipIndex]?.name || ("Clip " + (effect.clipIndex + 1))}:</b> {effect.speed === 0.5 ? "50% slow motion" : effect.speed === 0.75 ? "75% slow motion" : "normal speed"}{effect.zoom ? " · animated push-in zoom" : ""}{effect.reason ? " — " + effect.reason : ""}</p>)}</div>}{plan.transitions && <p><b>Transitions:</b> {plan.transitions}</p>}{plan.colorGrade && <p><b>Colour:</b> {plan.colorGrade}</p>}{plan.soundDesign && <p><b>Sound:</b> {plan.soundDesign}</p>}{plan.notes?.map((note, i) => <p key={i}>• {note}</p>)}<details className="pt-2 text-xs text-zinc-500"><summary className="cursor-pointer">Full Gemini analysis</summary><pre className="mt-2 whitespace-pre-wrap font-sans leading-6">{planText}</pre></details></div> : <div className="flex min-h-24 flex-col items-center justify-center text-center"><Film size={30} className="mb-2 text-zinc-600"/><p className="text-sm text-zinc-400">Select clips and run Gemini analysis to build the edit plan.</p></div>}</div>
          {plan && <div className="mt-5 rounded-xl border border-white/10 bg-black/20 p-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="font-bold">07 / Render your MP4</h3><p className="text-xs text-zinc-500">Split segments · source trimming · fade transitions · title/caption overlays · clip effects · mixed soundtrack</p><label className="mt-2 block text-[10px] font-bold tracking-widest text-zinc-500">EXPORT QUALITY<select value={exportResolution} onChange={event => setExportResolution(event.target.value as "720p" | "1080p")} className="mt-1 rounded-lg border border-zinc-700 bg-[#090a0c] p-2 text-xs text-white"><option value="720p">720p · faster on phones</option><option value="1080p">1080p · Full HD</option><option value="1440p">2K · 1440p</option><option value="2160p">4K · 2160p · very demanding</option></select></label><label className="mt-2 block text-[10px] font-bold tracking-widest text-zinc-500">FRAME RATE<select value={exportFps} onChange={event => setExportFps(Number(event.target.value) as 30 | 60)} className="mt-1 rounded-lg border border-zinc-700 bg-[#090a0c] p-2 text-xs text-white"><option value={30}>30 FPS · standard</option><option value={60}>60 FPS · smoother motion</option></select></label><label className="mt-2 block text-[10px] font-bold tracking-widest text-zinc-500">VIDEO FORMAT<select value={exportAspect} onChange={event => setExportAspect(event.target.value as "landscape" | "vertical" | "square")} className="mt-1 rounded-lg border border-zinc-700 bg-[#090a0c] p-2 text-xs text-white"><option value="landscape">16:9 · YouTube / widescreen</option><option value="vertical">9:16 · TikTok / Reels / Shorts</option><option value="square">1:1 · Square</option></select></label></div><button disabled={rendering} onClick={ffmpegReady ? () => renderVideo() : loadRenderer} className="flex items-center justify-center gap-2 rounded-lg border border-red-500/40 px-4 py-3 text-xs font-bold text-red-300 hover:bg-red-500/10 disabled:opacity-40">{rendering ? <LoaderCircle size={16} className="animate-spin"/> : <RefreshCw size={16}/>} {ffmpegReady ? "RENDER MP4" : "LOAD VIDEO ENGINE"}</button></div>{rendering && <div className="mt-4 h-2 overflow-hidden rounded-full bg-zinc-800"><div className="h-full bg-red-500 transition-all" style={{width: progress + "%"}}/></div>}{previewUrl && <div className="mt-4 space-y-3"><video src={previewUrl} controls playsInline className="w-full rounded-xl bg-black"/><a href={downloadUrl} download="butcher-ai-edit.mp4" className="flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-3 text-sm font-bold hover:bg-red-500"><Download size={17}/> SAVE FINAL MP4</a></div>}</div>}
          {status && <p className="mt-3 text-xs text-zinc-400">{status}</p>}{error && <div role="alert" className="mt-4 flex gap-2 rounded-xl border border-red-800/60 bg-red-950/20 p-3 text-sm text-red-300"><AlertCircle size={18} className="shrink-0"/>{error}</div>}
        </section>
        <div className="mt-5 rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4 text-xs leading-5 text-zinc-400"><b className="text-amber-300">Current rendering limits:</b> Gemini analyses three still frames per clip and three from the reference, not full motion or soundtrack. You can reorder clips, set source in/out points, and set speed, cinematic push-in zoom and a basic impact-shake crop per clip. The timeline shows the ordered video segments. FFmpeg applies those treatments plus a subtle cinematic grade before joining clips with clean cuts. Tempo estimation and soundtrack mixing are now available. Beat-aware trim snapping, drag-to-reorder video clips, local save/restore of edit versions and two independently volume-controlled audio inputs are now available. Automatic speech-to-caption transcription, draggable independent timeline lanes, and per-audio-track start offsets are now available. Optical-flow motion estimation and automatic transition matching from reference footage remain future work. Frame-blended slow motion and selectable soft crossfades are available. Colour grading, three caption looks, voice cleanup, 2K/4K output and 30/60 FPS encoding are now selectable. 2K/4K and 60 FPS can exceed mobile browser memory and processing limits; test with short footage first.</div>
        <footer className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-[11px] text-zinc-600 sm:flex-row"><span>BUTCHER AI VIDEO STUDIO · V3</span><span>iPhone · Android · Desktop</span><span>Acougueiro 🥷🇧🇷</span></footer>
      </section>
    </main>
  );
}
