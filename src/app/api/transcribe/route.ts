import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextResponse } from "next/server";

export const maxDuration = 60;

type TranscriptSegment = { text: string; start: number; end: number };

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Gemini API key is not configured in Vercel." }, { status: 500 });

    const form = await request.formData();
    const file = form.get("audio");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose an audio file to transcribe." }, { status: 400 });
    if (!file.type.startsWith("audio/")) return NextResponse.json({ error: "The transcription source must be an audio file." }, { status: 400 });
    if (file.size > 18 * 1024 * 1024) return NextResponse.json({ error: "Keep the audio file under 18 MB for this browser-friendly transcription." }, { status: 413 });

    const bytes = Buffer.from(await file.arrayBuffer());
    const ai = new GoogleGenerativeAI(apiKey);
    const model = ai.getGenerativeModel({
      model: "gemini-2.5-flash",
      generationConfig: { responseMimeType: "application/json", temperature: 0.1 }
    });
    const result = await model.generateContent([
      "Transcribe the spoken words in this audio. Return only JSON in this exact shape: {\"segments\":[{\"text\":\"spoken words\",\"start\":0.0,\"end\":1.8}]}. Include accurate start and end times in seconds for each short caption segment. Keep the original language and wording. Do not invent speech. Split long speech into readable caption segments, normally 2–8 words each. If no speech is audible, return {\"segments\":[]}.",
      { inlineData: { data: bytes.toString("base64"), mimeType: file.type } }
    ]);
    const raw = result.response.text().replace(/^\`\`\`(?:json)?\\s*/i, "").replace(/\\s*\`\`\`$/, "");
    const parsed = JSON.parse(raw) as { segments?: TranscriptSegment[] };
    const segments = Array.isArray(parsed.segments) ? parsed.segments.slice(0, 300).flatMap(segment => {
      if (!segment || typeof segment.text !== "string") return [];
      const start = Number(segment.start);
      const end = Number(segment.end);
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) return [];
      return [{ text: segment.text.trim().slice(0, 120), start, end }];
    }).filter(segment => segment.text) : [];
    return NextResponse.json({ success: true, segments });
  } catch (error) {
    console.error("Gemini transcription error:", error);
    return NextResponse.json({ error: "Speech transcription failed. Try a shorter supported audio file." }, { status: 500 });
  }
}
