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

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["@livekit/rtc-node", "ws"],

  // Dev-only. `next dev` blocks cross-origin requests for /_next/* assets from
  // any hostname it was not started with, so opening the app on a phone at
  // http://192.168.x.x:3000 served the HTML but refused the JavaScript: the
  // page rendered the server-side spinner and never hydrated.
  //
  // Matching is on hostname alone -- no scheme, no port -- and `*` stands for
  // exactly one label, which for an IPv4 address is one octet. Private ranges
  // are listed rather than a single address because the LAN IP changes
  // between networks. trycloudflare covers quick tunnels.
  // Has no effect on `next build` / `next start`.
  allowedDevOrigins: [
    "192.168.*.*",
    "10.*.*.*",
    "172.16.*.*",
    "*.trycloudflare.com",
  ],
};

export default nextConfig;
