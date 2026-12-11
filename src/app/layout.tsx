
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Narrative",
  description: "A mobile-first AI video editing workspace."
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
