import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextResponse } from "next/server";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Gemini API key is not configured in Vercel." }, { status: 500 });

    const body = await request.json();
    const language = typeof body.language === "string" ? body.language.trim().slice(0, 60) : "";
    const cues = Array.isArray(body.cues) ? body.cues.slice(0, 300) : [];
    if (!language || !cues.length || cues.some((cue: unknown) => typeof cue !== "string" || cue.length > 120)) {
      return NextResponse.json({ error: "Provide a target language and up to 300 valid caption cues." }, { status: 400 });
    }

    const ai = new GoogleGenerativeAI(apiKey);
    const model = ai.getGenerativeModel({
      model: "gemini-2.5-flash",
      generationConfig: { responseMimeType: "application/json", temperature: 0.1 }
    });
    const result = await model.generateContent([
      "Translate each caption into the requested language. Preserve meaning, names, tone, and order. Keep each translation concise enough for an on-screen subtitle. Return only JSON with this exact shape: {\\"translations\\":[\\"...\\"]}. Return exactly one translation for each input item.",
      JSON.stringify({ language, cues })
    ]);
    const parsed = JSON.parse(result.response.text()) as { translations?: unknown[] };
    if (!Array.isArray(parsed.translations) || parsed.translations.length !== cues.length || parsed.translations.some(item => typeof item !== "string")) {
      return NextResponse.json({ error: "The translation service returned an invalid response. Try again." }, { status: 502 });
    }
    return NextResponse.json({ success: true, translations: parsed.translations.map(item => String(item).trim().slice(0, 120)) });
  } catch (error) {
    console.error("Gemini caption translation error:", error);
    return NextResponse.json({ error: "Caption translation failed. Try again with fewer cues." }, { status: 500 });
  }
}
