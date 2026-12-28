// app/layout.tsx
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Backlog Killer",
  description: "Redécouvre ta bibliothèque Steam",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // La Content-Security-Policy (proxy.ts) utilise un nonce par requête :
  // une page générée au build n'en porterait pas et ses scripts seraient
  // bloqués.
  await connection();

  return (
    <html lang="fr">
      <body className={inter.className}>
        {children}
      </body>
    </html>
  );
}
