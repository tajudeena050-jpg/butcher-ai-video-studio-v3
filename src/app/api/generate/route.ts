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
The user asks: ${prompt}

Source clips (index is zero-based):
${clips.map((clip: {index:number;name:string;size:number}) => `Clip ${clip.index}: ${String(clip.name).slice(0,120)}`).join("\n")}

You will receive labelled still frames sampled from the real source videos. Frames with clipIndex -1 belong to the optional style reference. Visually inspect every image. Use visible content to recommend a coherent story order. Do not claim to have watched motion or heard audio; these are still frames only.

Return ONLY valid JSON with this exact structure:
{
 "title":"short edit title",
 "storyArc":"opening, development and climax in a few sentences",
 "clipOrder":[0,1],
 "transitions":"practical transition recommendation",
 "colorGrade":"visual grade recommendation",
 "soundDesign":"music and sound design recommendation (not claiming audio was heard)",
 "notes":["short actionable note"]
}
clipOrder must contain each source clip index exactly once, in the recommended sequence. Use the actual clip indices from the list. Keep recommendations practical for a simple browser editor that currently joins full clips with straight cuts. Do not suggest unimplemented effects as if they will be rendered automatically.`,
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
    let editPlan;
    try {
      const clean = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
      editPlan = JSON.parse(clean);
    } catch {
      return NextResponse.json({ success: true, plan: raw, editPlan: { clipOrder: clips.map((clip: {index:number}) => clip.index) } });
    }

    const validIndices = new Set(clips.map((clip: {index:number}) => clip.index));
    const proposed = Array.isArray(editPlan.clipOrder) ? editPlan.clipOrder.filter((index: unknown) => Number.isInteger(index) && validIndices.has(index as number)) : [];
    editPlan.clipOrder = [...new Set(proposed)];
    for (const clip of clips) if (!editPlan.clipOrder.includes(clip.index)) editPlan.clipOrder.push(clip.index);

    return NextResponse.json({ success: true, plan: raw, editPlan });
  } catch (error) {
    console.error("Gemini visual analysis error:", error);
    return NextResponse.json({ error: "Gemini could not analyse these frames. Please try again with smaller clips." }, { status: 500 });
  }
}
