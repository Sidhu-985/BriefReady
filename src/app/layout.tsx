import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Literata } from "next/font/google";
import "./globals.css";

/** Our words. */
const ours = Bricolage_Grotesque({ variable: "--font-ours", subsets: ["latin"] });
/** The client's words. Used wherever the request is quoted, and nowhere else. */
const client = Literata({ variable: "--font-client", subsets: ["latin"], style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: "BriefReady: find what the client didn't say",
  description:
    "Paste a client's project request. BriefReady quotes what's confirmed, flags what's vague, and writes the questions to send back.",
};

export const viewport: Viewport = { themeColor: "#10131f", colorScheme: "dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${ours.variable} ${client.variable}`}>
      <body>{children}</body>
    </html>
  );
}
