"use client";

import { useState } from "react";
import {
  Film,
  Upload,
  WandSparkles,
  Scissors,
  Play,
  Sparkles,
  Video,
  LoaderCircle,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [plan, setPlan] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function generateEditingPlan() {
    if (!file || !prompt.trim() || loading) return;

    setLoading(true);
    setError("");
    setPlan("");

    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Uploaded video: ${file.name} ( ${(file.size / 1024 / 1024).toFixed(1)} MB ).\nEditing request: ${prompt.trim()}\nCreate a practical edit plan for this footage. Do not claim you inspected the video itself; the file has not been uploaded to the AI service yet.`,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "AI generation failed. Please try again.");
      }

      setPlan(data.plan || "The AI returned an empty editing plan.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#050505] text-white">
      <header className="flex items-center justify-between border-b border-red-900/40 px-6 py-5">
        <div>
          <h1 className="text-xl font-black tracking-wider">
            BUTCHER <span className="text-red-600">AI</span>
          </h1>
          <p className="text-xs text-gray-500">VIDEO STUDIO</p>
        </div>
        <span className="rounded-full border border-red-800 px-3 py-1 text-xs text-red-400">
          STUDIO V3
        </span>
      </header>

      <section className="mx-auto max-w-6xl px-5 py-12">
        <div className="mb-10">
          <p className="mb-3 text-sm font-bold tracking-[0.3em] text-red-500">
            YOUR CREATIVE WORKSPACE
          </p>
          <h2 className="text-4xl font-black md:text-6xl">
            EDIT WITHOUT <span className="text-red-600">LIMITS.</span>
          </h2>
          <p className="mt-4 text-gray-400">
            Describe your vision and get an AI-powered editing blueprint.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-red-900/40 bg-[#101010] p-6">
            <div className="mb-5 flex items-center gap-3">
              <Upload className="text-red-500" />
              <h3 className="text-lg font-bold">Choose your video</h3>
            </div>
            <label className="flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-red-800 bg-black p-6 text-center transition hover:border-red-500">
              <Video size={36} className="mb-3 text-red-500" />
              <span className="font-semibold">Choose video file</span>
              <span className="mt-2 text-xs text-gray-500">
                MP4, MOV or WebM
              </span>
              <input
                type="file"
                accept="video/mp4,video/quicktime,video/webm,video/*"
                className="hidden"
                onChange={(event) => {
                  setFile(event.target.files?.[0] || null);
                  setPlan("");
                  setError("");
                }}
              />
            </label>
            {file && (
              <div className="mt-3 flex items-start gap-2 text-sm text-green-400">
                <CheckCircle2 size={17} className="mt-0.5 shrink-0" />
                <span className="break-all">
                  {file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB
                </span>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-red-900/40 bg-[#101010] p-6">
            <div className="mb-5 flex items-center gap-3">
              <WandSparkles className="text-red-500" />
              <h3 className="text-lg font-bold">Tell the AI your vision</h3>
            </div>
            <textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="Example: Make a cinematic gaming montage with beat-synced cuts, smooth slow motion, clean color grading and subtle impact effects..."
              className="min-h-48 w-full resize-none rounded-xl border border-gray-800 bg-black p-4 text-sm outline-none focus:border-red-600"
            />
            <p className="mt-3 text-xs text-gray-500">
              Include your preferred pacing, transitions, effects and audio style.
            </p>
          </div>
        </div>

        <div className="mt-6 rounded-2xl border border-red-900/40 bg-[#101010] p-6">
          <h3 className="mb-5 flex items-center gap-2 font-bold">
            <Scissors className="text-red-500" />
            AI editing blueprint
          </h3>
          <div className="min-h-40 rounded-xl border border-gray-800 bg-black p-5">
            {loading ? (
              <div className="flex min-h-32 flex-col items-center justify-center text-center">
                <LoaderCircle size={32} className="mb-3 animate-spin text-red-500" />
                <p className="font-semibold">Building your editing plan...</p>
                <p className="mt-2 text-xs text-gray-500">
                  Gemini is preparing your creative blueprint.
                </p>
              </div>
            ) : plan ? (
              <div className="whitespace-pre-wrap text-sm leading-7 text-gray-200">
                {plan}
              </div>
            ) : (
              <div className="flex min-h-32 flex-col items-center justify-center text-center">
                <Film size={35} className="mb-3 text-gray-600" />
                <p className="font-semibold">Your editing blueprint will appear here</p>
                <p className="mt-2 text-xs text-gray-500">
                  Choose a video, describe your vision, then generate your plan.
                </p>
              </div>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl border border-red-800 bg-red-950/30 p-4 text-sm text-red-300">
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            {error}
          </div>
        )}

        <button
          disabled={!file || !prompt.trim() || loading}
          onClick={generateEditingPlan}
          className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl bg-red-700 p-4 font-black transition hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {loading ? <LoaderCircle size={20} className="animate-spin" /> : <Sparkles size={20} />}
          {loading ? "GENERATING PLAN..." : "GENERATE AI EDITING PLAN"}
          {!loading && <Play size={18} />}
        </button>

        <p className="mt-3 text-center text-xs text-gray-600">
          Current stage: Gemini generates an editing blueprint. Automatic video rendering is not connected yet.
        </p>

        <footer className="mt-16 border-t border-gray-900 pt-6 text-center text-xs text-gray-600">
          BUTCHER AI VIDEO STUDIO © 2026
          <p className="mt-2">Acougueiro 🥷🇧🇷</p>
        </footer>
      </section>
    </main>
  );
}
