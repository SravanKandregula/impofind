# IMPOFIND

Real-time multiplayer social deduction word game built with Next.js App Router, TypeScript, Tailwind CSS, and Firebase Spark (Anonymous Auth + Realtime Database).

Live target: https://impofind.zssfalcon.dpdns.org

## Features
- **Zero-login play:** Silent Firebase Anonymous Authentication; enter a display name and create or join rooms with a 6-character code or QR code.
- **Local & Online Modes:**
  - **Local Mode:** Unlimited spoken turn discussion (`Word Spoken — Next Player`).
  - **Online Mode:** Server-authoritative 45-second turn countdown, single-word Enter submission (Unicode supported), and timeout auto-advance.
- **Automatic & Manual Word Selection:** Curated word bank avoiding repeats, or atomic volunteer word setter.
- **Private Security:** Secret words (`privateAssignments`) and unrevealed votes (`privateVotes`) are strictly isolated per UID via Firebase RTDB rules (`database.rules.json`); full imposter roles stay server-only until `ROUND_RESULTS`.
- **Multi-Round & Scoring:** Plurality voting, 7-second private Reveal Word peek, 7-second Results phase, 8-second disconnect grace period with automatic host failover and imposter-disconnect Draw handling, plus Play More with cumulative session scores.

## Local Development
1. Copy `.env.example` to `.env.local` and fill in your Firebase Web (`NEXT_PUBLIC_FIREBASE_*`) and Admin SDK (`FIREBASE_*`) credentials.
2. Publish `database.rules.json` to Firebase Realtime Database and enable **Anonymous** sign-in under Firebase Authentication.
3. Install dependencies and run verification checks:
   ```bash
   npm install
   npm run typecheck
   npm test
   npm run build
   npm run dev
   ```

## Production Deployment (Vercel Hobby + Cloudflare)
1. Import the repository into Vercel (`Framework Preset: Next.js`).
2. Add all environment variables from `.env.example` (setting `NEXT_PUBLIC_APP_URL=https://impofind.zssfalcon.dpdns.org`).
3. Add domain `impofind.zssfalcon.dpdns.org` in Vercel Project Settings -> Domains.
4. Add the DNS record (e.g. `CNAME` `impofind`) in Cloudflare pointing to the Vercel target shown in the Domains panel.
