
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
  Clock3,
  Settings,
} from "lucide-react";

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [file, setFile] = useState<File | null>(null);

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
            Turn your ideas into professional videos with AI.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-red-900/40 bg-[#101010] p-6">
            <div className="mb-5 flex items-center gap-3">
              <Upload className="text-red-500" />
              <h3 className="text-lg font-bold">Upload your video</h3>
            </div>

            <label className="flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-red-800 bg-black p-6 text-center">
              <Video size={36} className="mb-3 text-red-500" />
              <span className="font-semibold">Choose video file</span>
              <span className="mt-2 text-xs text-gray-500">
                MP4, MOV or WebM
              </span>

              <input
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) =>
                  setFile(e.target.files?.[0] || null)
                }
              />
            </label>

            {file && (
              <p className="mt-3 break-all text-sm text-green-400">
                Selected: {file.name}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-red-900/40 bg-[#101010] p-6">
            <div className="mb-5 flex items-center gap-3">
              <WandSparkles className="text-red-500" />
              <h3 className="text-lg font-bold">AI editing prompt</h3>
            </div>

            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe how you want your video edited..."
              className="min-h-48 w-full resize-none rounded-xl border border-gray-800 bg-black p-4 text-sm outline-none focus:border-red-600"
            />

            <p className="mt-3 text-xs text-gray-500">
              Describe your editing style, transitions, effects and music.
            </p>
          </div>
        </div>

        <div className="mt-6 rounded-2xl border border-red-900/40 bg-[#101010] p-6">
          <h3 className="mb-5 flex items-center gap-2 font-bold">
            <Scissors className="text-red-500" />
            Editing workspace
          </h3>

          <div className="flex min-h-40 flex-col items-center justify-center rounded-xl border border-gray-800 bg-black text-center">
            <Film size={35} className="mb-3 text-gray-600" />
            <p className="font-semibold">Your editing timeline</p>
            <p className="mt-2 text-xs text-gray-500">
              Your video workspace will appear here.
            </p>
          </div>
        </div>

        <button
          disabled={!file || !prompt.trim()}
          onClick={() =>
            alert("Studio interface ready. AI video processing is the next integration.")
          }
          className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl bg-red-700 p-4 font-black transition hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Sparkles size={20} />
          START AI EDITING
          <Play size={18} />
        </button>

        <footer className="mt-16 border-t border-gray-900 pt-6 text-center text-xs text-gray-600">
          BUTCHER AI VIDEO STUDIO © 2026
          <p className="mt-2">Acougueiro 🥷🇧🇷</p>
        </footer>
      </section>
    </main>
  );
}
