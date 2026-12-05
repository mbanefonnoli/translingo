/**
 * Copyright 2026 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Translingo",
    template: "%s · Translingo",
  },
  description:
    "Live interpretation for in-person events. The speaker talks; everyone "
    + "listens in their own language on their own phone.",
  applicationName: "Translingo",
};

export const viewport: Viewport = {
  themeColor: "#156661",
  // Deliberately no maximum-scale / user-scalable: attendees must be able to
  // zoom. Width and initial-scale already default to device-width / 1.
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
