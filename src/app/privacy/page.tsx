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

import type { Metadata } from "next";
import Link from "next/link";
import SiteFooter from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "Privacy",
  description:
    "What Translingo processes, who processes it, and what is kept.",
};

// TODO: replace with the real contact address before any public event.
const CONTACT_EMAIL = "privacy@example.com";

export default function PrivacyPage() {
  return (
    <div className="page page-top">
      <div className="container enter">
        <p className="wordmark" style={{ marginBottom: 20 }}>
          Trans<em>lingo</em>
        </p>

        <h1 className="display display-lg" style={{ marginBottom: 20 }}>
          <em>Privacy</em>
        </h1>

        <p className="body" style={{ marginBottom: 32 }}>
          Translingo translates a speaker&rsquo;s voice, live, so that an
          audience can listen in their own language. This page says plainly
          what that involves.
        </p>

        <hr className="rule" />

        <section style={{ padding: "28px 0" }}>
          <h2 className="label" style={{ marginBottom: 12 }}>
            What is processed
          </h2>
          <ul className="body-sm" style={{ paddingLeft: 20 }}>
            <li style={{ marginBottom: 8 }}>
              <strong>The speaker&rsquo;s audio.</strong> While the organizer
              has their microphone on, that audio is streamed out for
              translation. If they also share browser tab audio, that is
              included too.
            </li>
            <li style={{ marginBottom: 8 }}>
              <strong>The translated audio</strong> generated from it, which
              is what listeners hear.
            </li>
            <li style={{ marginBottom: 8 }}>
              <strong>Subtitles</strong> — a text transcript of the translated
              speech, shown on each listener&rsquo;s screen.
            </li>
            <li>
              <strong>The language you choose</strong>, so the right audio
              reaches you.
            </li>
          </ul>

          <p className="body-sm" style={{ marginTop: 16 }}>
            Listeners&rsquo; microphones are never used. The listening page
            does not request microphone access at all.
          </p>
        </section>

        <hr className="rule" />

        <section style={{ padding: "28px 0" }}>
          <h2 className="label" style={{ marginBottom: 12 }}>
            Who processes it
          </h2>
          <ul className="body-sm" style={{ paddingLeft: 20 }}>
            <li style={{ marginBottom: 8 }}>
              <strong>Google</strong> — the speaker&rsquo;s audio is sent to
              the Google Gemini API, which produces the translated audio and
              subtitles. It is handled under Google&rsquo;s terms, not ours.
            </li>
            <li>
              <strong>LiveKit</strong> — carries the audio between the
              speaker, the translator and your device.
            </li>
          </ul>
        </section>

        <hr className="rule" />

        <section style={{ padding: "28px 0" }}>
          <h2 className="label" style={{ marginBottom: 12 }}>
            What Translingo keeps
          </h2>
          <p className="body-sm" style={{ marginBottom: 12 }}>
            <strong>Nothing.</strong> This application does not record audio,
            does not save subtitles, and has no database. Everything exists
            only while the session is running, and is gone when it ends or the
            server restarts.
          </p>
          <p className="body-sm">
            There are no accounts, no cookies for tracking, and no analytics
            or advertising scripts. Your chosen language and subtitle text size
            are stored in your own browser so the page remembers them; they are
            never sent anywhere.
          </p>
          <p className="body-sm" style={{ marginTop: 12 }}>
            What Google and LiveKit retain is governed by their own policies.
            Translingo cannot delete data held by them on your behalf.
          </p>
        </section>

        <hr className="rule" />

        <section style={{ padding: "28px 0" }}>
          <h2 className="label" style={{ marginBottom: 12 }}>
            If you would rather not take part
          </h2>
          <p className="body-sm">
            Simply close the page. Nothing of yours is being captured, so
            there is nothing to withdraw. If you are the speaker, turning the
            microphone off stops audio leaving the room immediately.
          </p>
        </section>

        <hr className="rule" />

        <section style={{ padding: "28px 0" }}>
          <h2 className="label" style={{ marginBottom: 12 }}>
            Contact
          </h2>
          <p className="body-sm">
            Questions about this page:{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              style={{ textDecoration: "underline", color: "inherit" }}
            >
              {CONTACT_EMAIL}
            </a>
          </p>
          <p className="body-sm" style={{ marginTop: 12, fontStyle: "italic" }}>
            Placeholder address — replace it with a monitored inbox before
            using Translingo at a public event.
          </p>
        </section>

        <hr className="rule" />

        <p style={{ padding: "28px 0" }}>
          <Link
            href="/"
            className="btn btn-outline"
            style={{ display: "inline-block" }}
          >
            Back
          </Link>
        </p>

        <SiteFooter />
      </div>
    </div>
  );
}
