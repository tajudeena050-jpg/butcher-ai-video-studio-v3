
import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "Gemini API key is not configured." },
        { status: 500 }
      );
    }

    const { prompt } = await request.json();

    if (!prompt || typeof prompt !== "string") {
      return NextResponse.json(
        { error: "Please provide an editing prompt." },
        { status: 400 }
      );
    }

    const ai = new GoogleGenerativeAI(apiKey);

    const model = ai.getGenerativeModel({
      model: "gemini-2.5-flash"
    });

    const result = await model.generateContent(
      `You are BUTCHER AI VIDEO STUDIO, a professional video editing assistant.

Create a detailed editing plan based on this request:
${prompt}

Include:
1. Editing style
2. Scene arrangement
3. Transitions
4. Color grading
5. Effects
6. Audio recommendations
7. Final export settings`
    );

    return NextResponse.json({
      success: true,
      plan: result.response.text()
    });
  } catch (error) {
    console.error("Gemini error:", error);

    return NextResponse.json(
      { error: "AI generation failed. Please try again." },
      { status: 500 }
    );
  }
}
