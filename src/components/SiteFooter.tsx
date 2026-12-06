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

import Link from "next/link";

/**
 * Footer shown on every page. The privacy link is the reason it exists:
 * attendees are members of the public who did not choose this software, so
 * the disclosure has to be reachable from wherever they happen to be.
 */
export default function SiteFooter({ note }: { note?: string }) {
  return (
    <footer className="site-footer">
      <span>Translingo</span>
      <Link href="/privacy">Privacy</Link>
      {note && <span>{note}</span>}
      <span>
        Translated live by{" "}
        <a
          href="https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-live-3-5-translate/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Gemini Live Translate
        </a>
      </span>
    </footer>
  );
}
