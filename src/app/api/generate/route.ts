import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextResponse } from "next/server";

export const maxDuration = 60;

type FrameInput = { clipIndex: number; label: string; data: string };

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Gemini API key is not configured in Vercel." }, { status: 500 });

    const body = await request.json();
    const prompt = typeof body.prompt === "string" ? body.prompt.slice(0, 5000) : "";
    const clips = Array.isArray(body.clips) ? body.clips.slice(0, 6) : [];
    const frames: FrameInput[] = Array.isArray(body.frames) ? body.frames.slice(0, 24) : [];
    if (!prompt.trim() || !clips.length || !frames.length) {
      return NextResponse.json({ error: "Add video clips and an editing prompt, then try again." }, { status: 400 });
    }

    const parts: Array<string | { inlineData: { data: string; mimeType: string } }> = [
      `You are BUTCHER AI VIDEO STUDIO, a professional narrative video editor.
User's creative direction: ${prompt}

Source clips (zero-based indices):
${clips.map((clip: {index:number;name:string;size:number}) => `Clip ${clip.index}: ${String(clip.name).slice(0,120)}`).join("\n")}

The user prompt is the highest-priority creative instruction. Follow it exactly wherever the renderer supports it; never add captions, titles, logos, or text unless explicitly requested. If the prompt explicitly asks for slow motion, recommend 0.5 speed on the relevant clips; if it asks for fast editing, use faster pacing. You receive three still frames per source clip and, if supplied, three still frames from a reference edit. Frames with clipIndex -1 are the reference and are provided first. Inspect reference stills first, then source stills. Use the reference as style guidance, but do not claim to have inspected motion, transitions, beat timing, or audio from still images. These are still images: do not claim to have watched motion, measured original speed, or heard the soundtrack.

Create an actionable edit decision list for the renderer. The renderer supports:
- per-clip speed: 0.3, 0.4, 0.5, 0.65, 0.75, 1, 1.5, or 2 (use slow motion selectively for visually important moments)
- per-clip subtle animated centre push-in zoom: true or false
- per-clip subtle impact shake: true or false, only for visually intense highlight moments
- per-clip brief flash: true or false, only at a deliberate impact transition, never on every clip
- clip order, source trimming, selectable cut/fade/crossfade transitions, colour grade, audio mix, and timed caption overlays are applied by the local renderer when configured by the user
- selectable clean cuts, fades and short crossfades between clips
- source in/out trimming and ordered segments
- soundtrack and ambience mixing with separate offsets and volume controls
- title overlays, caption overlays and timed caption cues
- colour grading, voice cleanup, and selectable export aspect ratio, resolution and frame rate
- client-side soundtrack tempo/energy estimation and optional manual trim snapping to detected beat peaks (the audio itself is not sent to Gemini)
The AI receives sampled still frames, not continuous footage or source audio. Do not claim to have heard dialogue/music, measured motion, found exact action timestamps, or performed optical-flow interpolation. The renderer does not yet implement speed ramps, subject masking, split-screen layouts, or automatic word-boundary removal. You may recommend one visually distinctive sampled frame per clip as a highlight candidate, but do not invent motion or dialogue. The reference video is sampled at five temporal positions; compare its visible visual motifs against the source clips, but do not infer exact effect timestamps from stills.

Return ONLY valid JSON with this exact structure:
{
 "title":"short edit title",
 "storyArc":"opening, build-up, climax and ending in a few sentences",
 "clipOrder":[0,1],
 "clipEffects":[
   {"clipIndex":0,"speed":0.5,"zoom":true,"shake":false,"flash":false,"reason":"brief reason based on visible content"},
   {"clipIndex":1,"speed":1,"zoom":false,"shake":false,"reason":"brief reason"}
 ],
 "highlightPicks":[{"clipIndex":0,"frameLabel":"middle","score":9,"reason":"brief visible-content reason"}],
 "transitions":"recommend a supported cut, fade or short crossfade based on pacing",
 "colorGrade":"brief description of the subtle cinematic grade",
 "soundDesign":"soundtrack recommendation only; do not claim audio was heard",
 "notes":["short actionable editing note"]
}

clipOrder must contain every source clip index exactly once. clipEffects must contain exactly one entry per source clip and use only the supported speeds 0.3, 0.4, 0.5, 0.65, 0.75, 1, 1.5, or 2. Use slow motion only when the visible frame content suggests a highlight/action beat; if uncertain, choose 1.0. Set zoom true only for selected hero moments. Set shake true only for a visually intense highlight and otherwise false. Do not invent clips or content. Keep every recommendation achievable by the renderer.`,
    ];

    for (const frame of frames) {
      if (!frame || typeof frame.data !== "string" || frame.data.length > 900000) continue;
      parts.push({ inlineData: { data: frame.data, mimeType: "image/jpeg" } });
      parts.push(`Frame label: ${frame.clipIndex === -1 ? "reference video" : "source clip " + frame.clipIndex}, ${String(frame.label).slice(0,40)}.`);
    }

    const ai = new GoogleGenerativeAI(apiKey);
    const model = ai.getGenerativeModel({
      model: "gemini-2.5-flash",
      generationConfig: { responseMimeType: "application/json", temperature: 0.35 }
    });
    const result = await model.generateContent(parts);
    const raw = result.response.text();
    let editPlan: any;
    try {
      const clean = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
      editPlan = JSON.parse(clean);
    } catch {
      return NextResponse.json({ success: true, plan: raw, editPlan: { clipOrder: clips.map((clip: {index:number}) => clip.index), clipEffects: clips.map((clip: {index:number}) => ({ clipIndex: clip.index, speed: 1, zoom: false, reason: "Default safe edit." })) } });
    }

    const validIndices = new Set(clips.map((clip: {index:number}) => clip.index));
    const proposed = Array.isArray(editPlan.clipOrder) ? editPlan.clipOrder.filter((index: unknown) => Number.isInteger(index) && validIndices.has(index as number)) : [];
    editPlan.clipOrder = [...new Set(proposed)];
    for (const clip of clips) if (!editPlan.clipOrder.includes(clip.index)) editPlan.clipOrder.push(clip.index);

    const rawEffects = Array.isArray(editPlan.clipEffects) ? editPlan.clipEffects : [];
    editPlan.highlightPicks = Array.isArray(editPlan.highlightPicks) ? editPlan.highlightPicks.slice(0, clips.length).flatMap((pick: any) => {
      if (!pick || !validIndices.has(pick.clipIndex) || !["opening", "middle", "ending"].includes(pick.frameLabel)) return [];
      const score = Number(pick.score);
      return [{ clipIndex: pick.clipIndex, frameLabel: pick.frameLabel, score: Number.isFinite(score) ? Math.max(1, Math.min(10, Math.round(score))) : 5, reason: typeof pick.reason === "string" ? pick.reason.slice(0, 180) : "Visually distinctive frame." }];
    }) : [];
    editPlan.clipEffects = clips.map((clip: {index:number}) => {
      const found = rawEffects.find((item: any) => item && item.clipIndex === clip.index);
      const speed = [0.3, 0.4, 0.5, 0.65, 0.75, 1, 1.5, 2].includes(Number(found?.speed)) ? Number(found.speed) : 1;
      return {
        clipIndex: clip.index,
        speed,
        zoom: found?.zoom === true,
        shake: found?.shake === true,
        flash: found?.flash === true,
        reason: typeof found?.reason === "string" ? found.reason.slice(0, 220) : "Balanced pacing."
      };
    });
    return NextResponse.json({ success: true, plan: raw, editPlan });
  } catch (error) {
    console.error("Gemini visual analysis error:", error);
    return NextResponse.json({ error: "Gemini could not analyse these frames. Please try again with smaller clips." }, { status: 500 });
  }
}
