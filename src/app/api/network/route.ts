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

import { NextRequest, NextResponse } from "next/server";
import os from "node:os";

/**
 * GET /api/network — the LAN address attendees should use.
 *
 * Exists because of a conflict the organizer cannot resolve from the browser:
 * `navigator.mediaDevices` is only defined in a secure context, so the
 * broadcast console must run on `localhost` (or HTTPS) for the microphone to
 * work at all — but a `localhost` URL is useless to an attendee's phone,
 * where it resolves to the phone itself.
 *
 * The page therefore stays on localhost and asks the server, which can see
 * the real interfaces, what address to put in the QR code.
 */
export async function GET(req: NextRequest) {
  const host = req.headers.get("host") || "";
  const port = host.includes(":") ? host.split(":").pop() : "";

  const candidates: string[] = [];
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const addr of addresses ?? []) {
      // `family` is "IPv4" on Node 18+ and 4 on older runtimes.
      const isIPv4 = addr.family === "IPv4" || (addr.family as unknown) === 4;
      if (isIPv4 && !addr.internal) {
        candidates.push(addr.address);
      }
    }
  }

  // Prefer the usual private ranges; a VPN or virtual adapter can otherwise
  // win and hand out an address the phone cannot reach.
  const privateFirst = candidates.sort((a, b) => {
    const rank = (ip: string) =>
      ip.startsWith("192.168.") ? 0 : ip.startsWith("10.") ? 1 : 2;
    return rank(a) - rank(b);
  });

  const lanAddress = privateFirst[0] ?? null;

  return NextResponse.json({
    lanAddress,
    lanOrigin: lanAddress
      ? `http://${lanAddress}${port ? `:${port}` : ""}`
      : null,
    allAddresses: candidates,
  });
}
