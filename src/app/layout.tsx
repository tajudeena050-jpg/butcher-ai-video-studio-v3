
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "STORY STUDIO",
  description: "Your AI-powered professional video editing studio."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
