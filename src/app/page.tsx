"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";
import { Film, Upload, Scissors, Play, Sparkles, Video, LoaderCircle, AlertCircle, Trash2, Clapperboard, Download, RefreshCw } from "lucide-react";

type FrameSample = { clipIndex: number; label: string; data: string };
type ClipEffect = { clipIndex: number; speed?: number; zoom?: boolean; shake?: boolean; flash?: boolean; reason?: string };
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
    const samplePoints = clipIndex === -1
      ? [["opening", 0.06], ["early", 0.27], ["middle", 0.5], ["late", 0.73], ["ending", 0.94]] as const
      : [["opening", 0.12], ["middle", 0.5], ["ending", 0.88]] as const;
    for (const [label, fraction] of samplePoints) {
      const seeked = waitFor(video, "seeked");
      video.currentTime = Math.min(Math.max(0, video.duration * fraction), Math.max(0, video.duration - 0.08));
      await seeked;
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
  const [exportFps, setExportFps] = useState<30 | 60>(60);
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
  const [exportAspect, setExportAspect] = useState<"landscape" | "vertical" | "square">("vertical");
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
  const [referencePreviewUrl, setReferencePreviewUrl] = useState("");
  const [musicPreviewUrl, setMusicPreviewUrl] = useState("");
  useEffect(() => {
    if (!music) { setMusicPreviewUrl(""); return; }
    const url = URL.createObjectURL(music);
    setMusicPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [music]);
  useEffect(() => {
    if (!reference) { setReferencePreviewUrl(""); return; }
    const url = URL.createObjectURL(reference);
    setReferencePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [reference]);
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
  useEffect(() => { try { const saved = localStorage.getItem("story-studio-versions"); if (saved) setVersions(JSON.parse(saved)); } catch { /* Ignore invalid local history. */ } }, []);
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
      let referenceFrames: FrameSample[] = [];
      if (reference) {
        setStatus("Analysing your Inspo reference first…");
        referenceFrames = (await sampleVideo(reference, -1)).map(frame => ({ ...frame, label: "reference-" + frame.label }));
      }
      const clipFrames = await Promise.all(clips.map((file, index) => sampleVideo(file, index)));
      setStatus("Sending sampled frames to Gemini for visual analysis…");
      const response = await fetch("/api/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          clips: clips.map((file, index) => ({ index, name: file.name, size: file.size })),
          frames: [...referenceFrames, ...clipFrames.flat()]
        })
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Gemini analysis failed.");
      const editPlan: EditPlan = data.editPlan || { clipOrder: clips.map((_, index) => index) };
      const instruction = prompt.toLowerCase();
      const asksSlow = /slow[ -]?mo|slow motion/.test(instruction);
      const asksFast = /fast edit|fast[- ]paced|speed up|make it faster/.test(instruction);
      const explicitSpeed = instruction.match(/(?:^|\s)(0\.3|0\.4|0\.5|1\.5|2)(?:x)?(?:\s|$)/i);
      const requestedSpeed = explicitSpeed ? Number(explicitSpeed[1]) : asksSlow ? 0.5 : asksFast ? 1.5 : null;
      const asksBeatSync = /beat[ -]?sync|sync (the )?cuts|cuts? on (the )?beat|on[- ]beat/.test(instruction);
      if (asksBeatSync && !music) throw new Error("Import your song first so the editor can analyse its beat and align the cuts.");
      let renderTrims = trimRanges;
      if (asksBeatSync && music) {
        const detected = await analyseSoundtrack();
        if (detected) {
          const beatDuration = 60 / detected.bpm;
          const synced: Record<number, TrimRange> = { ...trimRanges };
          for (const clipIndex of (manualOrder ?? editPlan.clipOrder ?? clips.map((_, i) => i))) {
            const current = trimRanges[clipIndex] ?? { start: 0, end: clipDurations[clipIndex] || 0 };
            const selectedEffect = editPlan.clipEffects?.find(effect => effect.clipIndex === clipIndex);
            const speed = asksSlow ? 0.5 : asksFast ? 1.5 : Number(selectedEffect?.speed) || 1;
            const sourceAvailable = Math.max(0.1, Math.min(current.end, clipDurations[clipIndex] || current.end) - current.start);
            const outputDuration = sourceAvailable / Math.max(0.3, speed);
            const beatCount = Math.max(1, Math.round(outputDuration / beatDuration));
            const targetSourceDuration = Math.min(sourceAvailable, beatCount * beatDuration * Math.max(0.3, speed));
            synced[clipIndex] = { start: current.start, end: current.start + Math.max(0.1, targetSourceDuration) };
          }
          renderTrims = synced;
        }
      }
      if (requestedSpeed !== null) editPlan.clipEffects = clips.map((_, clipIndex) => ({ ...(editPlan.clipEffects?.find(effect => effect.clipIndex === clipIndex) || { clipIndex }), clipIndex, speed: requestedSpeed }));
      if (/no text|no captions|without text|clean video/.test(instruction)) {
        setTitleText(""); setCaptionText(""); setCaptionCues([]);
      }
      setPlan(editPlan);
      setPlanText(data.plan || "Gemini analysed the supplied frames.");
      setStatus("Gemini built your edit plan. Starting the automatic video render…");
      await renderVideo(editPlan, renderTrims, asksBeatSync);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not analyse these videos.");
      setStatus("");
    } finally { setLoading(false); }
  }

  async function analyseSoundtrack(): Promise<{ bpm: number; beats: number; times: number[] } | null> {
    if (!music || analysingMusic) return null;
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
      const detected = { bpm, beats: peaks.length, times: peaks };
      setBeatInfo(detected);
      setStatus("Estimated soundtrack tempo: " + bpm + " BPM. The soundtrack will be included in the MP4.");
      return detected;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not analyse this soundtrack.");
      return null;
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
    try { localStorage.setItem("story-studio-versions", JSON.stringify(next)); } catch { setError("Could not save version in browser storage."); }
  }
  function restoreVersion(v: (typeof versions)[number]) {
    setPrompt(v.prompt); setManualOrder(v.order); setTrimRanges(v.trims); setManualEffects(v.effects); setTitleText(v.titleText); setTransitionStyle(v.transitionStyle); setPreviewUrl(""); setDownloadUrl("");
    setStatus("Saved edit version restored.");
  }
  function exportProjectSettings() {
    const project = { schemaVersion: 1, prompt, order: manualOrder ?? plan?.clipOrder ?? clips.map((_, i) => i), trims: trimRanges, effects: manualEffects, titleText, captionText, transitionStyle, exportResolution, exportAspect, exportFps, gradeContrast, gradeSaturation, gradeBrightness, captionStyle, voiceEnhance, captionCues };
    const url = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "story-studio-studio-project.json"; anchor.click(); URL.revokeObjectURL(url);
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
        const seeked = waitFor(video, "seeked"); video.currentTime = time; await seeked; ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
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

  async function renderVideo(planOverride?: EditPlan, trimOverride?: Record<number, TrimRange>, beatSync = false) {
    const activePlan = planOverride ?? plan;
    const activeTrims = trimOverride ?? trimRanges;
    const activeTransition = beatSync ? "cut" : /smooth|soft transition|cinematic transition/.test(prompt.toLowerCase()) ? "crossfade" : transitionStyle;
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
        const instruction = prompt.toLowerCase();
        const explicitSpeed = instruction.match(/(?:^|\s)(0\.3|0\.4|0\.5|1\.5|2)(?:x)?(?:\s|$)/i);
        const promptSpeed = explicitSpeed ? Number(explicitSpeed[1]) : /slow[ -]?mo|slow motion/.test(instruction) ? 0.5 : /fast edit|fast[- ]paced|speed up|make it faster/.test(instruction) ? 1.5 : null;
        const speed = promptSpeed ?? ([0.3, 0.4, 0.5, 0.65, 0.75, 1.5, 2].includes(Number(effect?.speed)) ? Number(effect?.speed) : 1);
        const trim = activeTrims[sourceIndex] ?? { start: 0, end: clipDurations[sourceIndex] || 0 };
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
        const fadeFilters = activeTransition === "fade" ? ",fade=t=in:st=0:d=0.18,fade=t=out:st=" + Math.max(0, sourceDuration / speed - 0.18).toFixed(3) + ":d=0.18" : "";
        const slowMotionBlend = speed < 1 && frameBlendSlowMo ? ",tblend=all_mode=average" : "";
        const flashFilter = effect?.flash ? ",eq=brightness='if(lt(t,0.09),0.55,0)'" : "";
        const rampRequested = /speed ramp|speedramp|ramp up/.test(instruction);
        const ptsFilter = rampRequested && speed === 1 ? "setpts='if(lt(T,0.8),PTS,PTS*0.5+0.4/TB)'" : "setpts=" + pts + "*PTS";
        const videoFilter = ptsFilter + slowMotionBlend + "," + baseScale + motionZoom + `,setsar=1,eq=contrast=${gradeContrast}:saturation=${gradeSaturation}:brightness=${gradeBrightness}` + flashFilter + (activeTransition === "crossfade" ? "" : fadeFilters);
        setStatus("Applying " + (speed < 1 ? Math.round(speed * 100) + "% speed slow motion" : "normal speed") + " to clip " + (position + 1) + " of " + uniqueOrder.length + "…");
        const reverseRequested = /\breverse\b/.test(prompt.toLowerCase()) && (activePlan.highlightPicks?.length ? activePlan.highlightPicks[0].clipIndex === sourceIndex : position === uniqueOrder.length - 1);
        const args = ["-ss", trimStart.toFixed(3), "-i", input, "-t", sourceDuration.toFixed(3)];
        if (reverseRequested) {
          args.push("-filter_complex", "[0:v]" + videoFilter + ",split=2[vnormal][vreversein];[vreversein]reverse[vreverse];[vnormal][vreverse]concat=n=2:v=1:a=0[vout]", "-map", "[vout]", "-map", "0:a:0?");
        } else {
          args.push("-map", "0:v:0", "-map", "0:a:0?", "-vf", videoFilter);
        }
        if (speed !== 1 || voiceEnhance) {
          const audioFilters: string[] = [];
          if (speed < 0.5) audioFilters.push("atempo=0.5", "atempo=" + (speed / 0.5)); else if (speed !== 1) audioFilters.push("atempo=" + speed);
          if (voiceEnhance) audioFilters.push("highpass=f=80", "lowpass=f=12000", "afftdn=nf=-25");
          args.push("-af", audioFilters.join(","));
        }
        args.push("-r", String(exportFps), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", output);
        await ffmpeg.exec(args);
        list.push("file '" + output + "'");
      }
      setStatus("Joining the AI-selected clip order into your MP4…");
      if (activeTransition === "crossfade" && uniqueOrder.length > 1) {
        const transitionSeconds = 0.25;
        const durations = uniqueOrder.map(sourceIndex => {
          const trim = activeTrims[sourceIndex] ?? { start: 0, end: clipDurations[sourceIndex] || 0 };
          const instruction = prompt.toLowerCase();
          const explicitSpeed = instruction.match(/(?:^|\s)(0\.3|0\.4|0\.5|1\.5|2)(?:x)?(?:\s|$)/i);
          const promptSpeed = explicitSpeed ? Number(explicitSpeed[1]) : /slow[ -]?mo|slow motion/.test(instruction) ? 0.5 : /fast edit|fast[- ]paced|speed up|make it faster/.test(instruction) ? 1.5 : null;
          const speed = promptSpeed ?? (manualEffects[sourceIndex]?.speed ?? activePlan.clipEffects?.find(item => item.clipIndex === sourceIndex)?.speed ?? 1);
          const safeSpeed = [0.3, 0.4, 0.5, 0.65, 0.75, 1.5, 2].includes(Number(speed)) ? Number(speed) : 1;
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
        await ffmpeg.exec([...inputs, "-filter_complex", filters.join(";"), "-map", "[vout]", "-map", "0:a:0?", "-r", String(exportFps), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "story-studio-final.mp4"]);
      } else {
        await ffmpeg.writeFile("edit_list.txt", new TextEncoder().encode(list.join("\n")));
        await ffmpeg.exec(["-f", "concat", "-safe", "0", "-i", "edit_list.txt", "-c", "copy", "-movflags", "+faststart", "story-studio-final.mp4"]);
      }
      let currentOutput = "story-studio-final.mp4";
      if (music || ambience) {
        setStatus("Mixing soundtrack and ambience audio lanes…");
        const inputs = ["-i", "story-studio-final.mp4"];
        const audioLabels: string[] = [];
        const filters: string[] = [];
        let nextInput = 1;
        if (music) {
          await ffmpeg.writeFile("story-studio-music.bin", await fetchFile(music));
          inputs.push("-itsoffset", String(musicOffset), "-stream_loop", "-1", "-i", "story-studio-music.bin");
          filters.push("[" + nextInput + ":a]volume=" + String(musicVolume) + "[music]");
          audioLabels.push("[music]");
          nextInput++;
        }
        if (ambience) {
          await ffmpeg.writeFile("story-studio-ambience.bin", await fetchFile(ambience));
          inputs.push("-itsoffset", String(ambienceOffset), "-stream_loop", "-1", "-i", "story-studio-ambience.bin");
          filters.push("[" + nextInput + ":a]volume=" + String(ambienceVolume) + "[ambience]");
          audioLabels.push("[ambience]");
        }
        const audioOutput = audioLabels.length === 1 ? audioLabels[0] : "[mixed]";
        if (audioLabels.length > 1) filters.push(audioLabels.join("") + "amix=inputs=" + audioLabels.length + ":duration=longest:dropout_transition=2[mixed]");
        await ffmpeg.exec([...inputs, "-filter_complex", filters.join(";"), "-map", "0:v:0", "-map", audioOutput, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", "story-studio-with-audio-lanes.mp4"]);
        currentOutput = "story-studio-with-audio-lanes.mp4";
      }
      const promptForbidsText = /no text|no captions|without text|clean video/.test(prompt.toLowerCase());
      if (!promptForbidsText && (titleText.trim() || captionText.trim() || captionCues.length)) {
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
          await makeOverlay("story-studio-text.png", ctx => {
            if (titleText.trim()) drawLines(ctx, titleText, 92 * (outputHeight / 720), `bold ${48 * (outputHeight / 720)}px Arial`, outputWidth * 0.84, 58 * (outputHeight / 720));
            if (captionText.trim()) drawLines(ctx, captionText, 620 * (outputHeight / 720), `bold ${34 * (outputHeight / 720)}px Arial`, outputWidth * 0.84, 44 * (outputHeight / 720));
          });
          overlayInputs.push("-i", "story-studio-text.png");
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
            const fileName = "story-studio-cue-" + cueIndex + "-" + wordIndex + ".png";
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
        await ffmpeg.exec(["-i", currentOutput, ...overlayInputs, "-filter_complex", graph, "-map", finalLabel, "-map", "0:a?", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-c:a", "copy", "-movflags", "+faststart", "story-studio-texted.mp4"]);
        currentOutput = "story-studio-texted.mp4";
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
    <main className="narrative-app min-h-screen bg-black text-white">
      <header className="narrative-topbar">
        <button aria-label="Close project" onClick={() => { if (confirm("Close this edit and clear the current workspace?")) window.location.reload(); }} className="narrative-icon">×</button>
        <strong>Narrative</strong>
        <button onClick={() => document.getElementById("narrative-export")?.scrollIntoView({ behavior: "smooth", block: "center" })} className="narrative-export">Export</button>
      </header>
      <section className="narrative-editor">
        <div className="narrative-preview-wrap">
          <div className="narrative-preview">
            {previewUrl ? <video key={previewUrl} src={previewUrl} controls playsInline className="narrative-preview-video" /> : clips.length && clipPreviewUrls[activePreviewIndex] ? <video key={clipPreviewUrls[activePreviewIndex]} src={clipPreviewUrls[activePreviewIndex]} controls playsInline className="narrative-preview-video" /> : <label className="narrative-empty"><Video size={34}/><span>Import videos to start editing</span><small>Choose multiple clips from your phone</small><input type="file" multiple accept="video/*" onChange={e => { void addClips(e.target.files); e.currentTarget.value = ""; }}/></label>}
          </div>
          {previewUrl && <p className="narrative-render-state">Edited preview · real rendered MP4</p>}
        </div>
        <section className="narrative-timeline">
          <div className="narrative-section-head"><span>Timeline</span><label className="narrative-add"><Upload size={15}/> Add clips<input type="file" multiple accept="video/*" onChange={e => { void addClips(e.target.files); e.currentTarget.value = ""; }}/></label></div>
          {clips.length ? <div className="narrative-clip-row">
            {(manualOrder ?? plan?.clipOrder ?? clips.map((_,i)=>i)).map((sourceIndex,position) => (
              <div key={sourceIndex} draggable onDragStart={() => setDraggedClip(sourceIndex)} onDragOver={e => e.preventDefault()} onDrop={() => reorderDraggedClip(sourceIndex)} onDragEnd={() => setDraggedClip(null)} className={"narrative-clip " + (activePreviewIndex===sourceIndex ? "selected" : "")}>
                <button className="narrative-thumb" onClick={() => { setActivePreviewIndex(sourceIndex); setPreviewUrl(""); }}>
                  {clipPreviewUrls[sourceIndex] ? <video src={clipPreviewUrls[sourceIndex]} muted playsInline preload="metadata"/> : <Film size={18}/>}<span>{position+1}</span>
                </button>
                <div className="narrative-clip-tools"><button onClick={() => moveClip(sourceIndex,-1)} disabled={position===0}>‹</button><button onClick={() => splitClip(sourceIndex)}>Split</button><button onClick={() => removeClipAt(sourceIndex)} aria-label="Delete clip"><Trash2 size={13}/></button></div>
                <div className="narrative-trim">
                  <label>In <input type="number" min="0" step="0.1" value={(trimRanges[sourceIndex]?.start ?? 0).toFixed(1)} onChange={e => { const start=Math.max(0,Number(e.target.value)||0); setTrimRanges(v=>({...v,[sourceIndex]:{start,end:Math.max(start+0.1,v[sourceIndex]?.end ?? clipDurations[sourceIndex] ?? start+0.1)}})); }}/></label>
                  <label>Out <input type="number" min="0.1" step="0.1" value={(trimRanges[sourceIndex]?.end ?? clipDurations[sourceIndex] ?? 0).toFixed(1)} onChange={e => { const end=Math.max(0.1,Number(e.target.value)||0.1); setTrimRanges(v=>({...v,[sourceIndex]:{start:Math.min(v[sourceIndex]?.start ?? 0,end-0.1),end}})); }}/></label>
                </div>
                <select aria-label="Clip speed" value={manualEffects[sourceIndex]?.speed ?? plan?.clipEffects?.find(x=>x.clipIndex===sourceIndex)?.speed ?? 1} onChange={e=>setManualEffects(v=>({...v,[sourceIndex]:{...(v[sourceIndex]??{speed:1,zoom:false,shake:false}),speed:Number(e.target.value)}}))}><option value={1}>1×</option><option value={0.3}>0.3×</option><option value={0.4}>0.4×</option><option value={0.5}>0.5× slow</option><option value={1.5}>1.5× fast</option><option value={2}>2× fast</option></select>
              </div>
            ))}
          </div> : <p className="narrative-muted">Your imported clips will appear here.</p>}
          <div className="narrative-track-label">VIDEO</div>
          {music && <div className="narrative-audio-track"><span>♫</span><span>{music.name}</span><button onClick={()=>setMusic(null)}>Remove</button></div>}
          {reference && <div className="narrative-inspo"><span>Inspo</span><span>{reference.name}</span><button onClick={()=>setReference(null)}>×</button></div>}
        </section>
        <section className="narrative-assets">
          <label className="narrative-asset-button"><Upload size={16}/> Inspo video<input type="file" accept="video/*" onChange={e=>setReference(e.target.files?.[0]||null)}/></label>
          <label className="narrative-asset-button"><span className="text-lg">♫</span> Import Song<input type="file" accept="audio/*" onChange={e=>{setMusic(e.target.files?.[0]||null);setBeatInfo(null);setMusicWaveform([]);}}/></label>
          {music && musicPreviewUrl && <audio controls preload="metadata" src={musicPreviewUrl} className="narrative-audio-player"/>}
        </section>
        <form className="narrative-prompt" onSubmit={e=>{e.preventDefault();void generateEditingPlan();}}>
          <label htmlFor="narrative-prompt-input" className="sr-only">Ask anything</label>
          <textarea id="narrative-prompt-input" value={prompt} onChange={e=>setPrompt(e.target.value)} rows={2} placeholder="Ask anything..."/>
          <label className="narrative-attach" aria-label="Attach videos"><Upload size={18}/><input type="file" multiple accept="video/*" onChange={e=>{void addClips(e.target.files);e.currentTarget.value="";}}/></label>
          <button type="submit" disabled={!clips.length||!prompt.trim()||loading||rendering} aria-label="Send prompt">{loading||rendering?<LoaderCircle size={19} className="animate-spin"/>:<span>↑</span>}</button>
        </form>
        {(status||error) && <div className="narrative-feedback">{status && <p>{status}</p>}{error && <p role="alert">{error}</p>}{rendering && <div className="narrative-progress"><span style={{width:progress+"%"}}/></div>}</div>}
        <details className="narrative-more"><summary>Editing controls</summary><div className="narrative-settings">
          <label>Transition <select value={transitionStyle} onChange={e=>setTransitionStyle(e.target.value as "cut"|"fade"|"crossfade")}><option value="cut">Clean cut</option><option value="fade">Fade</option><option value="crossfade">Crossfade</option></select></label>
          <label><input type="checkbox" checked={frameBlendSlowMo} onChange={e=>setFrameBlendSlowMo(e.target.checked)}/> Blend frames for slow motion</label>
          <label><input type="checkbox" checked={manualEffects[activePreviewIndex]?.zoom ?? !!plan?.clipEffects?.find(x=>x.clipIndex===activePreviewIndex)?.zoom} onChange={e=>setManualEffects(v=>({...v,[activePreviewIndex]:{...(v[activePreviewIndex]??{speed:1,zoom:false,shake:false}),zoom:e.target.checked}}))}/> Smooth zoom on selected clip</label>
          <label><input type="checkbox" checked={manualEffects[activePreviewIndex]?.shake ?? false} onChange={e=>setManualEffects(v=>({...v,[activePreviewIndex]:{...(v[activePreviewIndex]??{speed:1,zoom:false,shake:false}),shake:e.target.checked}}))}/> Impact shake on selected clip</label>
          <label>Music volume <input type="range" min="0" max="1" step="0.05" value={musicVolume} onChange={e=>setMusicVolume(Number(e.target.value))}/></label>
          <button onClick={analyseSoundtrack} disabled={!music||analysingMusic}>{analysingMusic?"Analysing beat…":"Analyse song beat"}</button>
          <button onClick={snapTrimsToBeats} disabled={!beatInfo}>Snap clip trims to beats</button>
          {beatInfo && <p>{beatInfo.bpm} BPM detected · {beatInfo.beats} peaks</p>}
        </div></details>
        <section id="narrative-export" className="narrative-export-panel">
          <div><strong>Export video</strong><p>MP4 · 9:16 vertical · 1080p · 60 FPS</p></div>
          <button disabled={!clips.length||!plan||rendering} onClick={()=>{if(ffmpegReady){void renderVideo();}else{void loadRenderer();}}}>{rendering?"Rendering…":ffmpegReady?"Render & Export":"Load video engine"}</button>
          {previewUrl && <a href={downloadUrl} download="narrative-edit.mp4"><Download size={16}/> Save video to phone</a>}
          <p className="narrative-muted">The first export loads the browser video engine. Keep this page open while it renders.</p>
        </section>
      </section>
    </main>
  );
}
