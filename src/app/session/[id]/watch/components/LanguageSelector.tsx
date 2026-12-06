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

"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import {
  SUPPORTED_LANGUAGES,
  SHORTLIST_LANGUAGES,
  getLanguageByCode,
} from "@/lib/languages";

interface LanguageSelectorProps {
  sessionId: string;
  currentLanguage: string;
  onLanguageChange: (
    languageCode: string,
    translatorIdentity: string | null
  ) => void;
  disabled?: boolean;
  allowedLanguages?: string[];
}

export default function LanguageSelector({
  sessionId,
  currentLanguage,
  onLanguageChange,
  disabled = false,
  allowedLanguages,
}: LanguageSelectorProps) {
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const activeLanguageRef = useRef(currentLanguage);

  // Keep ref in sync with current language
  useEffect(() => {
    activeLanguageRef.current = currentLanguage;
  }, [currentLanguage]);

  /**
   * Tell the server we no longer need `lang`.
   *
   * This component is the SINGLE owner of unsubscribe calls. Every decrement
   * of the server-side subscriberCount originates here, because the count is
   * what decides when a bridge is torn down — and a bridge torn down early
   * cuts off other attendees still listening to that language.
   *
   * `releasedRef` makes release idempotent per language. Unmount and
   * `beforeunload` can both fire for a single departure (navigation runs
   * cleanup, closing the tab runs the listener), and without the guard that
   * would decrement twice.
   */
  const releasedRef = useRef<Set<string>>(new Set());

  const release = useCallback(
    (lang: string | null | undefined, viaBeacon: boolean) => {
      if (!lang || lang === "original") return;
      if (releasedRef.current.has(lang)) return;
      releasedRef.current.add(lang);

      const payload = JSON.stringify({ sessionId, targetLanguage: lang });

      if (viaBeacon) {
        const blob = new Blob([payload], { type: "application/json" });
        const sent = navigator.sendBeacon?.(
          "/api/translate/unsubscribe",
          blob
        );
        if (sent) return;
      }

      fetch("/api/translate/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    },
    [sessionId]
  );

  // Release on departure, whether that is a React unmount (navigation) or the
  // tab being closed. `release` is idempotent, so both firing is harmless.
  useEffect(() => {
    const onUnload = () => release(activeLanguageRef.current, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      release(activeLanguageRef.current, true);
    };
  }, [release]);

  const selectLanguage = useCallback(
    async (langCode: string) => {
      const previousLanguage = activeLanguageRef.current;
      if (langCode === previousLanguage) return;
      setError(null);

      if (langCode === "original") {
        // Hand the previous language back; no bridge is needed for original.
        release(previousLanguage, false);
        activeLanguageRef.current = "original";
        onLanguageChange("original", null);
        return;
      }

      setPendingCode(langCode);
      try {
        // The server unsubscribes `previousLanguage` as part of this call, so
        // we must not also release it here — that is the double-decrement.
        const res = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            targetLanguage: langCode,
            previousLanguage:
              previousLanguage !== "original" ? previousLanguage : undefined,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Translation request failed");
        }

        // The language we just moved to is live again, so a later departure
        // must be able to release it.
        releasedRef.current.delete(langCode);
        activeLanguageRef.current = langCode;
        onLanguageChange(langCode, data.translatorIdentity);
      } catch (err) {
        setError((err as Error).message);
        console.error("Translation request error:", err);
      } finally {
        setPendingCode(null);
      }
    },
    [sessionId, onLanguageChange, release]
  );

  const currentLang = getLanguageByCode(currentLanguage);
  const busy = pendingCode !== null;

  const isAllowed = (code: string) =>
    !allowedLanguages || allowedLanguages.includes(code);

  const shortlist = SHORTLIST_LANGUAGES.filter((l) => isAllowed(l.code));
  const shortlistCodes = new Set(shortlist.map((l) => l.code));
  const moreLanguages = SUPPORTED_LANGUAGES.filter(
    (l) => isAllowed(l.code) && !shortlistCodes.has(l.code)
  );

  return (
    <div style={{ width: "100%" }}>
      <h2 className="label" id="lang-heading" style={{ marginBottom: 12 }}>
        Choose your language
      </h2>

      <div
        className="lang-grid"
        role="group"
        aria-labelledby="lang-heading"
      >
        {shortlist.map((lang) => {
          const selected = currentLanguage === lang.code;
          return (
            <button
              key={lang.code}
              type="button"
              className="lang-card"
              aria-pressed={selected}
              disabled={disabled || busy}
              onClick={() => selectLanguage(lang.code)}
            >
              <span className="lang-card-flag" aria-hidden="true">
                {lang.flag}
              </span>
              <span className="lang-card-name">{lang.name}</span>
              {pendingCode === lang.code && (
                <span className="spinner" style={{ marginLeft: "auto" }} />
              )}
            </button>
          );
        })}
      </div>

      {moreLanguages.length > 0 && (
        // Open by default when the organizer's allowlist excludes every
        // shortlisted language, so the attendee is not left staring at an
        // empty grid with a collapsed list underneath.
        <details className="lang-more" open={shortlist.length === 0}>
          <summary>More languages ({moreLanguages.length})</summary>
          <label
            htmlFor="language-select"
            className="label"
            style={{ display: "block", margin: "8px 0 8px" }}
          >
            All languages
          </label>
          <select
            id="language-select"
            className="select-field"
            value={shortlistCodes.has(currentLanguage) ? "" : currentLanguage}
            disabled={disabled || busy}
            onChange={(e) => {
              if (e.target.value) selectLanguage(e.target.value);
            }}
          >
            <option value="">Select a language…</option>
            {moreLanguages.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.name}
              </option>
            ))}
          </select>
        </details>
      )}

      <div style={{ marginTop: 14 }}>
        <button
          type="button"
          className="btn btn-ghost"
          aria-pressed={currentLanguage === "original"}
          disabled={disabled || busy}
          onClick={() => selectLanguage("original")}
        >
          Listen to the original instead
        </button>
      </div>

      {/* Status feedback. aria-live so changes are announced rather than
          only shown. */}
      <div
        style={{ marginTop: 12, minHeight: 24 }}
        aria-live="polite"
        aria-atomic="true"
      >
        {busy && (
          <span className="status status--waiting">
            <span className="status-dot pulse" />
            Starting translation…
          </span>
        )}

        {!busy && currentLanguage !== "original" && currentLang && (
          <span className="status status--active">
            <span className="status-dot pulse" />
            Translating to {currentLang.name}
          </span>
        )}

        {!busy && currentLanguage === "original" && (
          <span className="status status--waiting">Original audio</span>
        )}

        {error && (
          <span className="status status--error" role="alert">
            {error}
          </span>
        )}
      </div>
    </div>
  );
}
