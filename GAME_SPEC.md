# IMPOSTER WORD GAME
## Complete Game Design, Functional Specification & Antigravity Implementation Prompt

**Document purpose:** This is the source-of-truth specification for designing and implementing the real-time multiplayer Imposter word game discussed with the project owner.

**Working title:** Imposter Word Game  
**Product type:** Real-time multiplayer social deduction party game  
**Target:** Mobile-first web application  
**Suggested deployment:** `game-name.zssfalcon.dpdns.org` (subject to DNS and hosting configuration)  
**Status:** Design specification; not yet an implemented or tested product.

---

# PART A — PRODUCT OVERVIEW

## 1. Game concept

The game is played by N players in a private room. A host creates the room and shares a unique room code or QR code. Each player joins using their own phone and enters a display name.

After the host confirms the player roster, the game selects one, two, or three imposters, according to the host's settings. Most players receive the same secret word. The imposters receive a different but related word.

The key twist is that **nobody is explicitly told who the imposters are — not even the imposters themselves**. Each player only sees their own assigned word. Players then take turns saying a related word, trying to blend in or identify suspicious responses.

After the configured speaking rounds, everyone votes for the suspected imposter(s). The game reveals the votes, imposter identities, round outcome and scores.

## 2. Core product principles

1. Every player uses their own phone.
2. Local and Online are two modes of the same real-time game.
3. Secret words and imposter assignments must remain private.
4. The server, not individual browsers, controls authoritative game state.
5. All connected devices must stay synchronized.
6. The game must handle disconnects and reconnects without corrupting the round.
7. The first release should be simple, reliable and mobile-first.
8. Do not add unrelated features or paid dependencies without approval.

---

# PART B — GAME MODES

## 3. Local Mode

Local Mode is for players who are physically together. Each player still uses their own phone.

- Players join the same online room using a room code or QR code.
- Players speak their word aloud to the people physically present.
- There is **no speaking timer**.
- There is no typing option in Local Mode.
- After speaking, the active player presses **“Word Spoken — Next Player”** on their own phone.
- The server advances the turn and updates all connected phones.
- The Reveal Word feature remains available to every player throughout the speaking phase.

Local Mode is not an offline mode. It still uses the real-time backend so room state and turns synchronize across phones.

## 4. Online Mode

Online Mode is for players in different locations.

- Each player joins the same room from their own device.
- Each player's turn has a **45-second default timer**.
- A player may either speak aloud in their own environment or type one word.
- The application does not transmit spoken audio and does not use speech recognition.
- Only manually typed words appear as text to everyone.
- A typed word remains private while being entered.
- Pressing Enter submits the word immediately.
- Once submitted, the word is broadcast to all players and cannot be edited.
- The next player's timer starts immediately after a valid submission.
- If the 45-second deadline expires, the server automatically ends that turn and advances to the next player.
- If a player speaks aloud rather than typing, they need a clear confirmation action to finish their turn. The suggested control is **“Spoken — Next Player”**.
- Exactly one word is accepted for a typed submission. Empty input and multiword phrases are rejected.

### Online timer implementation

The server stores the authoritative turn deadline. Devices display the remaining time based on that deadline. Do not run independent client timers as the source of truth.

If a player submits early, the server atomically completes the current turn and starts the next turn. If the deadline passes first, the server atomically marks the turn as timed out and starts the next one. A late submission must be rejected.

---

# PART C — ROOM AND LOBBY WORKFLOW

## 5. Landing page

The landing page should offer:

- Create Room
- Join Room
- How to Play

Use a clean, modern, mobile-first interface. The working title can be changed later.

## 6. Create Room

The host selects Create Room and configures:

- Game mode: Local or Online.
- Number of imposters: 1, 2 or 3.
- Number of speaking rounds.
- Word selection: Automatic or Manual.
- Voting duration: 20 seconds by default, adjustable by the host before the game starts.

On creation, the server generates:

- An unguessable internal room ID.
- A unique human-readable room code.
- A QR joining URL containing or resolving to the room code.
- A host player/session identity.
- Initial room state.

The room code must not be the only security credential. It is a joining locator, not permission to read private game data.

## 7. Join Room

Players can join in two ways.

### Join using room code

1. Open the application.
2. Select Join Room.
3. Enter the room code.
4. Enter a display name.
5. Join the lobby.

### Join using QR code

1. Scan the host's QR code.
2. The joining URL opens the application.
3. The room is identified automatically.
4. Enter a display name.
5. Join the lobby.

## 8. Player identity and names

- Each player enters a display name.
- Empty names are rejected.
- Duplicate names within the same room should be rejected or require a disambiguating suffix.
- Apply a reasonable length limit and sanitize display names.
- Player identity must be based on a stable authenticated/session ID, not only the display name.
- Anonymous authentication is suitable for an initial version, provided the session can be securely restored.

## 9. Waiting lobby

The lobby displays:

- Room code and QR code.
- Host name/indicator.
- Joined players.
- Connection status.
- Total player count.
- Host controls.
- Whether the host has confirmed the roster.

Players joining after a game has started must not be inserted into the active game. They should wait for the next game/session or be prevented from joining, according to the selected admission policy.

## 10. Host confirmation and start

1. Host reviews the roster.
2. Host confirms the players who will participate.
3. Server validates the player count and settings.
4. Host starts the game.
5. The active roster is frozen for that game.

Suggested minimum: four active players. The number of imposters must be less than the number of active players. These are recommended validation defaults and should be configurable in code rather than scattered throughout the UI.

---

# PART D — HOST SETTINGS

## 11. Game settings

The host configures these before starting:

| Setting | Options / default |
|---|---|
| Mode | Local / Online |
| Imposters | 1 / 2 / 3 |
| Speaking rounds | Host chooses number |
| Word selection | Automatic / Manual |
| Voting duration | 20 seconds default; host adjustable |
| Online speaking duration | 45 seconds default |
| Local speaking duration | No timer |

The online speaking duration is fixed at 45 seconds in the agreed initial design. The host-adjustable timer specifically discussed was the voting timer. Do not add a host speaking-timer setting without asking.

Once the game starts, lock the active game's settings. The host can change settings for a later Play More session.

---

# PART E — WORD SELECTION AND SECRET ASSIGNMENT

## 12. Automatic word selection

In Automatic mode, the system selects:

- One main word for normal players.
- One different but related word for imposters.
- The configured number of imposters.
- Random player assignments.

Example:

- Normal players receive **OCEAN**.
- Imposters receive **BEACH**.

The words must be related enough that the imposter can participate, but different enough that players can reason about suspicious answers.

For the first version, prefer a curated word-pair database rather than relying on a live AI call during every game. Each pair can store:

- Main word.
- Related word.
- Category.
- Difficulty.
- Language.
- Enabled/disabled status.

All selected imposters receive the same related word in the initial design. Normal players receive the main word.

## 13. Random imposter selection

- The server randomly chooses the configured number of active players.
- Use secure server-side randomness.
- Do not allow the host or clients to choose or inspect imposter identities.
- Do not expose role labels or visual clues before the results phase.
- Do not send the full assignment list to every client and hide it with CSS. The server must enforce private access.

## 14. Manual word selection

Manual mode allows a player to volunteer as the word setter.

Workflow:

1. Players are invited to volunteer.
2. A player volunteers.
3. The selected setter's name becomes visible to everyone.
4. The setter enters the main word and related imposter word.
5. The setter submits both words.
6. The submitted words disappear from the setter's screen after successful submission.
7. The server securely distributes each player's assignment.
8. The setter participates as a normal game participant and receives an assignment like everyone else.

Rules:

- The setter cannot choose the imposter players.
- The setter must not see the assignment list.
- The host must not see the assignment list.
- The server assigns words and imposters independently.
- The setter may remember the words they entered; the system cannot make a human forget them. The important requirement is that the application does not reveal who received which word.
- Validate that both words are non-empty and different.
- Reject invalid or excessively long entries.
- If no one volunteers, the host can cancel manual selection or switch to Automatic before the game starts.

Recommended default if multiple players volunteer: accept the first valid volunteer atomically and show that person as the setter. This is a proposed implementation default, not a separately confirmed gameplay decision.

---

# PART F — PRIVATE WORD REVEAL

## 15. Seven-second Reveal Word feature

Every player can reveal their own secret word at any time during the speaking rounds.

- Each player's screen has a Reveal Word button.
- It is available to all players throughout the speaking phase, not only during their own turn.
- After the player clicks it, their own word becomes visible on that device for exactly seven seconds.
- It automatically hides after seven seconds.
- The player may reveal it again at any time during the speaking phase.
- It does not pause or reset the active player's timer.
- Other players are not notified that someone revealed their word.
- The reveal must happen only on the requesting player's device.
- It must never broadcast the secret word to other players.
- Reveal is unavailable once speaking ends and voting begins.

The backend should authorize access only to the requesting player's own assignment. The UI can manage the seven-second display, but the private word itself must never be sent to another player's client.

---

# PART G — SPEAKING ROUNDS

## 16. Definition of a speaking round

One speaking round means every active player in the frozen game roster receives one turn.

Example: with six players and three speaking rounds, each of the six players gets one turn in each of the three rounds.

- Randomize the starting player for the first speaking round.
- Rotate the starting player in later rounds to improve fairness.
- Maintain a single authoritative active player and turn index on the server.
- Only the active player can complete or submit their turn.

## 17. Local Mode turn workflow

1. The active player sees their turn screen.
2. They may privately reveal their word.
3. They say one related word aloud to the people physically present.
4. They press **“Word Spoken — Next Player”** on their phone.
5. The server validates that they are the active player.
6. The server completes the turn and advances to the next player.
7. All connected phones update in real time.

Local Mode rules:

- No speaking timer.
- No typing.
- No automatic turn skipping.
- Only the active player can advance the turn.
- No one else can advance the active player's turn.

## 18. Online Mode turn workflow

Each active player gets 45 seconds.

### Option A: Speak aloud

1. Player sees their turn and 45-second countdown.
2. Player says one related word aloud in their own environment.
3. Player presses **“Spoken — Next Player”**.
4. Server validates and completes the turn.
5. Next player's 45-second timer starts immediately.

The application does not transmit audio or transcribe speech.

### Option B: Type one word

1. Active player enters one word.
2. Text remains private while being typed.
3. Player presses Enter.
4. Server validates the submission.
5. Submitted word immediately appears to everyone.
6. The turn is completed.
7. The next player's timer starts immediately.

Typing validation:

- Exactly one word.
- No whitespace-separated phrases.
- No empty submission.
- No editing after submission.
- No second submission for the same turn.
- Only the active player can submit.
- Enter submits; it does not add a new line.
- Support Unicode letters for future language support.

### Timeout

If the player does not complete their turn within 45 seconds:

1. Server deadline expires.
2. Turn is marked timed out.
3. No typed word is recorded.
4. Next player becomes active.
5. Next player's 45-second timer begins.

A player who speaks aloud but does not press the confirmation button is treated as not having completed the turn; timeout advances it.

## 19. Speaking phase completion

When all configured speaking rounds are complete:

- Stop accepting turns and typed words.
- Disable Reveal Word.
- Transition the room to Voting.
- Synchronize the voting screen across all devices.

---

# PART H — VOTING

## 20. Vote count

Each player can select a number of distinct suspects equal to the configured number of imposters.

| Imposters | Suspects each player may select |
|---:|---:|
| 1 | 1 |
| 2 | 2 |
| 3 | 3 |

## 21. Voting workflow

1. Voting starts simultaneously for all eligible players.
2. Each player sees the player roster and selects the required number of suspects.
3. A player cannot vote for themselves.
4. A player cannot select the same suspect twice.
5. A player cannot select an invalid or kicked player.
6. Votes remain private until voting closes.
7. Once submitted, votes cannot be changed.
8. If all eligible players submit valid ballots early, voting can close early.
9. Otherwise voting closes at the server deadline.

## 22. Voting duration

- Default: 20 seconds.
- Host can adjust the voting duration before the game starts.
- The server owns the authoritative deadline.
- All devices display the same remaining time.
- A complete valid ballot is required.
- The behaviour for incomplete ballots must be finalized before implementation. Recommended default: incomplete ballots are treated as no ballot and do not count.

## 23. Voting results

After voting closes, display:

- Every player's submitted selections.
- Total votes received by each player.
- Correct and incorrect selections.
- Actual imposter identities.
- Whether each imposter was identified.
- Points awarded.
- Round outcome.

Votes are private until the voting phase ends.

---

# PART I — SCORING

## 24. Original scoring intent

The original scoring rule described by the owner was:

- If an imposter is found, everyone gets a point except the imposter and the player who gave the imposter's name.
- If an imposter is not found, the imposter and the player who gave the name of the imposter get a point.

The owner later confirmed that when there are multiple imposters, players can cast multiple votes.

**Important:** The exact scoring interpretation for multiple imposters and the phrase “player who gave the imposter's name” must be confirmed before implementation. Do not silently replace this original rule with a different scoring model.

A proposed interpretation for discussion (not yet confirmed):

- For each imposter correctly identified, apply the agreed normal-player/identified-imposter/exact-voter rule.
- For each imposter not identified, apply the agreed escaped-imposter rule.
- Define whether “the player who gave the name” means any voter who selected that imposter, the first voter, or a single nominated player.
- Define whether a player can gain or lose multiple points in one round when there are multiple imposters.

## 25. Imposter disconnection draw rule

The owner confirmed:

- If an imposter disconnects during an active round, the round becomes a draw.
- Everyone gets one point.
- The draw is not reversed if that imposter reconnects later.

The server must determine whether the disconnected player is an imposter without revealing that information prematurely to other clients.

The draw applies to the active round. The game then continues according to the configured round schedule.

## 26. Score persistence

- Scores accumulate across rounds.
- Scores carry forward when the host selects Play More in the same session.
- A new game within Play More gets new words and new random imposter assignments.
- Round-specific votes and assignments are reset.
- Closing the room ends the session.

---

# PART J — RESULTS, NEXT ROUND AND END OF GAME

## 27. Seven-second results display

After voting closes and scoring is calculated, show the round results for seven seconds.

Display:

- Round number.
- Actual imposter identities.
- Votes cast by each player.
- Correct/incorrect vote indicators.
- Points earned.
- Updated scoreboard.
- Round outcome, including Draw if applicable.

The server controls the results phase and its end timestamp. All devices transition together.

## 28. Next round

If configured speaking rounds remain:

1. Complete the seven-second results display.
2. Reset round-specific turn and voting data.
3. Select a fresh word pair.
4. Randomly reassign imposters.
5. Distribute private assignments.
6. Randomize/rotate the starting player.
7. Begin the next speaking round.

Do not reuse the previous round's secret assignments.

## 29. Final leaderboard

After all configured rounds are completed, display:

- Final player rankings.
- Total scores.
- Ties where applicable.
- Round history or summary, if available.
- Play More.
- Close Room.

Do not invent a unique winner when scores are tied.

## 30. Play More

When the host selects Play More:

- Keep the same room and room code.
- Keep the session's cumulative scores.
- Allow the host to configure the next game.
- Allow the host to change the number of imposters.
- Allow the host to change the number of speaking rounds.
- Allow the host to change voting duration.
- Allow the host to choose Automatic or Manual word selection.
- Let players confirm participation.
- Generate a fresh word pair.
- Randomly reassign imposters.
- Reset game-specific votes, turns and assignments.
- Start the next game.

## 31. Close Room

When the host selects Close Room:

- Mark the room closed on the server.
- Notify all connected players.
- Disable game actions.
- Invalidate the room code.
- Return players to the main menu.
- Retain or delete session history according to the chosen data-retention policy.
- Do not allow the old room code to reopen the room.

---

# PART K — PLAYER MANAGEMENT AND DISCONNECTIONS

## 32. Host permissions

The host can:

- Create the room.
- View the player list.
- Confirm the roster.
- Configure settings before the game.
- Start the game.
- Kick players.
- Start Play More.
- Close the room.
- Transfer host control.

The host cannot:

- See imposter identities before results.
- Read all secret word assignments.
- Change a player's submitted vote.
- Alter active game scores.
- Change active game settings.

## 33. Kicking a player

1. Host selects a player.
2. Host chooses Kick.
3. Host confirms.
4. Server revokes that player's room membership.
5. Kicked player loses room access.
6. Other players receive an update.
7. The kicked player's prior contributions and score history remain recorded.

A kicked player cannot reconnect using the revoked session.

## 34. Normal player disconnect

- Mark player as Disconnected.
- Keep their roster entry and assignment.
- Other players continue.
- Player can reconnect with the same authenticated session.
- Do not give a second turn if their turn already completed.
- If they reconnect before voting closes, allow voting only if the rules and deadline permit.
- If they reconnect after voting closes, they wait for the next round.

## 35. Imposter disconnect

If any imposter disconnects during an active round:

1. Server detects and confirms the disconnection according to the heartbeat/grace policy.
2. Server checks the private assignment.
3. If the disconnected player is an imposter, the active round becomes a draw.
4. Stop speaking and voting.
5. Award one point to every player in the round roster.
6. Display Draw Results.
7. Continue according to the configured round schedule.

For two or three imposters, the disconnection of any one imposter triggers the draw.

If the imposter reconnects:

- Restore the same player identity.
- Restore the original assignment.
- Do not reverse the already-declared draw.
- Allow participation in subsequent rounds.

### Connection grace period

Mobile networks can briefly drop. Implement a heartbeat and short server-side grace period before officially marking a player disconnected. The exact grace duration should be a configurable technical constant and tested. Once officially marked disconnected during an active round, the confirmed imposter-draw rule applies.

## 36. Host disconnect

The room must not become stuck if the host disconnects.

Recommended behaviour:

- Preserve the game state.
- Automatically transfer host control to an eligible connected player, or allow a voluntary transfer.
- Do not reveal secret information during transfer.
- Do not reset timers or votes merely because the host disconnected.

---

# PART L — GAME STATE MACHINE

## 37. Authoritative states

Suggested room/game states:

1. `LOBBY`
2. `ROSTER_CONFIRMATION`
3. `WORD_SELECTION`
4. `WORD_ASSIGNMENT`
5. `SPEAKING`
6. `VOTING`
7. `ROUND_RESULTS`
8. `NEXT_ROUND_SETUP`
9. `FINAL_LEADERBOARD`
10. `CLOSED`

Additional terminal/exception state:

- `ROUND_DRAWN` or a draw outcome represented by a results state with `outcome = DRAW`.

Only the server may perform valid state transitions.

### Normal flow

`LOBBY → ROSTER_CONFIRMATION → WORD_SELECTION → WORD_ASSIGNMENT → SPEAKING → VOTING → ROUND_RESULTS`

Then:

- If rounds remain: `NEXT_ROUND_SETUP → WORD_SELECTION`
- If no rounds remain: `FINAL_LEADERBOARD`
- From final leaderboard: `PLAY_MORE` starts a new game in the same room, or `CLOSED`.

### Exception flow

- Imposter disconnect during active round → `ROUND_RESULTS` with Draw outcome.
- Host disconnect → preserve current state and transfer host.
- Room closed → `CLOSED`.

---

# PART M — TECHNICAL ARCHITECTURE

## 38. Recommended stack

A suitable starting stack, subject to checking current free-tier limits and service requirements:

| Layer | Suggested technology |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Styling | Tailwind CSS |
| Authentication | Firebase Anonymous Authentication |
| Real-time state/presence | Firebase Realtime Database |
| Persistent records | Firestore, where needed |
| Trusted game logic | Firebase Cloud Functions or another secure server runtime |
| QR code | QR-generation library |
| Hosting | Vercel Hobby, subject to its current terms/limits |
| DNS | Cloudflare |

Do not assume every service is free at every usage level. Verify quotas, region availability, deployment requirements and billing before committing. Do not introduce a paid dependency without asking the owner.

## 39. Server-authoritative responsibilities

The trusted backend must control:

- Room creation and room-code uniqueness.
- Player membership and permissions.
- Roster confirmation.
- Word-pair selection.
- Random imposter selection.
- Private word assignment.
- Turn ownership and turn completion.
- Online turn deadlines.
- Timeout transitions.
- Voting deadlines and closure.
- Vote validation.
- Scoring.
- Draw detection and scoring.
- Results phase timing.
- Play More and Close Room.
- Host transfer.
- Reconnection and kicked-player access.

Clients may display state and send requests, but cannot authoritatively set scores, roles, timers, room phase or another player's data.

## 40. Public and private data separation

### Public room data

May include:

- Room code (not the internal secret ID).
- Public player names.
- Connection status.
- Host indicator.
- Current phase.
- Current round.
- Current active player.
- Turn deadline.
- Publicly submitted typed words.
- Voting-submitted status, if revealing that status is desired.
- Results after voting closes.

### Private player data

Must include:

- The requesting player's own secret word.
- The requesting player's own assignment/role.
- Their private voting selections before voting closes.
- Session credentials.

### Server-only data

Must include:

- Full imposter list.
- Full player-to-word assignment map.
- Unrevealed votes.
- Secure room/session secrets.
- Scoring inputs before results are released.

Never put secret assignments in a public room document and rely on front-end hiding.

## 41. Suggested logical data model

This is a conceptual model. Adapt it to the chosen database and security rules.

```text
rooms/{roomId}
  roomCode
  status
  hostPlayerId
  gameMode
  createdAt
  settings
    imposterCount
    speakingRounds
    votingDuration
    wordSelectionMode

  players/{playerId}
    displayName
    connectionStatus
    isKicked
    totalScore
    joinedAt

  games/{gameId}
    status
    currentRound
    currentTurnIndex
    currentPlayerId
    turnDeadline
    votingDeadline
    publicWordPairMetadata

    privateAssignments/{playerId}
      secretWord
      isImposter

    turns/{turnId}
      playerId
      submissionType
      submittedWord
      completedAt
      timedOut

    privateVotes/{voterId}
      selectedPlayerIds
      submittedAt

    results/{resultId}
      outcome
      publicVoteSummary
      points
      revealedImposterIds
```

Apply strict database security rules. Private assignment and private vote paths must not be readable by other players or the host. Trusted server functions should write protected fields.

## 42. Real-time event catalogue

Suggested events:

- `ROOM_CREATED`
- `PLAYER_JOINED`
- `PLAYER_LEFT`
- `PLAYER_DISCONNECTED`
- `PLAYER_RECONNECTED`
- `PLAYER_KICKED`
- `PLAYERS_CONFIRMED`
- `GAME_STARTED`
- `WORD_SETTER_SELECTED`
- `WORD_PAIR_SUBMITTED`
- `ASSIGNMENTS_READY`
- `TURN_STARTED`
- `TURN_COMPLETED`
- `TURN_TIMED_OUT`
- `TYPED_WORD_SUBMITTED`
- `VOTE_SUBMITTED`
- `VOTING_CLOSED`
- `RESULTS_READY`
- `ROUND_DRAWN`
- `SCORE_UPDATED`
- `GAME_COMPLETED`
- `PLAY_MORE`
- `ROOM_CLOSED`
- `HOST_TRANSFERRED`

Every event must be authorized and validated. Use transactions, atomic updates or idempotency keys to prevent duplicate turns, votes and scoring.

---

# PART N — SECURITY, FAIRNESS AND RELIABILITY

## 43. Mandatory security requirements

1. Generate imposter assignments on the trusted server.
2. Use secure server-side randomness.
3. Never reveal imposter identities before results.
4. Do not give the host special access to private assignments.
5. A player can read only their own secret word.
6. A player can submit only for their own active turn.
7. Reject duplicate turn submissions.
8. Reject late submissions.
9. A player cannot vote for themselves.
10. Reject duplicate suspect selections.
11. Do not allow vote changes after submission.
12. Do not let clients set their own score.
13. Do not let clients change authoritative deadlines.
14. Revoke kicked players' access.
15. Authenticate reconnecting players.
16. Invalidate closed room codes.
17. Rate-limit room joining and sensitive actions.
18. Validate and sanitize all user-provided text.
19. Keep server secrets and API keys out of browser bundles.
20. Test database rules using multiple separate player accounts.

## 44. Reliability requirements

- Handle simultaneous joins.
- Handle simultaneous volunteer attempts.
- Handle duplicate requests.
- Handle temporary network drops.
- Recover the correct phase after reconnect.
- Keep all devices synchronized.
- Avoid duplicate score awards.
- Ensure a voting deadline closes only once.
- Ensure a results timer transitions only once.
- Handle host disconnect.
- Handle a player closing their browser.
- Prevent a stale browser tab from submitting an old turn.

---

# PART O — UI/UX REQUIREMENTS

## 45. Design direction

- Mobile-first and responsive.
- Modern, polished party-game aesthetic.
- Dark interface is a suitable starting direction.
- Clear typography and large touch targets.
- Simple navigation.
- Distinct phase indicators.
- Clear active-player display.
- Strong visibility for countdowns.
- Smooth but restrained transitions.
- Accessible contrast and focus states.
- Avoid distracting animations during voting.
- Never visually hint at imposter identity before results.

## 46. Required screens

1. Landing page.
2. Create Room.
3. Join Room.
4. Enter Display Name.
5. Waiting Lobby.
6. Host Roster Confirmation.
7. Game Settings.
8. Manual Word Setter Volunteer.
9. Manual Word Entry.
10. Private Secret Word.
11. Seven-second Reveal.
12. Local Speaking Turn.
13. Online Speaking/Typing Turn.
14. Online Timeout State.
15. Voting.
16. Voting Submitted/Waiting.
17. Round Results.
18. Draw Results.
19. Scoreboard.
20. Final Leaderboard.
21. Play More Settings.
22. Close Room Confirmation.
23. Disconnected/Reconnecting State.
24. Kicked/Room Closed State.

---

# PART P — TEST PLAN

## 47. Room and lobby tests

- Host can create a room.
- Room code is unique.
- QR opens the correct room.
- Players can join by code.
- Players can join by QR.
- Empty names are rejected.
- Duplicate names are handled.
- Host can confirm roster.
- Too few players are rejected.
- Invalid imposter count is rejected.
- Late joiners cannot alter the active roster.

## 48. Word and assignment tests

- Automatic pair is selected.
- Manual setter can volunteer.
- Setter identity is public.
- Simultaneous volunteers are handled atomically.
- Setter can submit two valid words.
- Invalid or identical words are rejected.
- Submitted words disappear from setter UI.
- Imposters are selected randomly.
- Normal players receive main word.
- Imposters receive related word.
- No client can read another player's word.
- Host cannot read assignments.

## 49. Speaking tests

- Local mode has no timer.
- Local active player can advance turn.
- Non-active player cannot advance turn.
- Online timer starts at 45 seconds.
- Online typed word remains private before submission.
- Enter submits one word.
- Submitted word becomes public.
- Multiple words are rejected.
- Empty input is rejected.
- A submitted word cannot be edited.
- Duplicate submission is rejected.
- Next timer starts immediately.
- Timeout advances automatically.
- Late submission is rejected.
- Reveal works for seven seconds.
- Reveal is private to the requesting device.
- Reveal does not pause the turn timer.
- Reveal is disabled during voting.

## 50. Voting and scoring tests

- One imposter permits one suspect selection.
- Two imposters permit two distinct selections.
- Three imposters permit three distinct selections.
- Self-vote is rejected.
- Duplicate suspect is rejected.
- Votes are private before closure.
- Votes cannot be changed after submission.
- Voting closes at the server deadline.
- Early close works when all valid ballots are submitted.
- Incomplete ballots follow the selected rule.
- Results reveal the correct information.
- Scoring follows the finalized scoring decision.
- Draw awards one point to every eligible player exactly once.

## 51. Disconnect and replay tests

- Normal player disconnect does not stop the game.
- Normal player reconnects with the same identity.
- Reconnected player retains assignment.
- Imposter disconnect causes a draw.
- Any one of multiple imposters disconnecting causes a draw.
- Reconnection does not reverse a draw.
- Host disconnect transfers control safely.
- Kicked player cannot rejoin.
- Results phase lasts seven seconds.
- Next round gets fresh words and assignments.
- Play More retains session scores.
- Play More resets game-specific data.
- Close Room invalidates the code.

## 52. Security and concurrency tests

- Multiple devices receive synchronized state.
- Client cannot set timer deadline.
- Client cannot set score.
- Client cannot inspect full assignments.
- Client cannot inspect unrevealed votes.
- Duplicate events do not double-score.
- Simultaneous submissions are handled safely.
- Reconnection cannot impersonate another player.
- Old browser tabs cannot submit stale actions.
- Database security rules are tested with multiple users.

---

# PART Q — DEVELOPMENT PLAN

## 53. Implementation phases

Build in controlled, testable phases.

| Phase | Scope |
|---|---|
| 1 | Inspect repository, setup, architecture and design system |
| 2 | Landing page and responsive navigation |
| 3 | Room creation, room code and QR |
| 4 | Join flow, player identity and lobby |
| 5 | Host permissions, roster confirmation and settings |
| 6 | Automatic/manual word selection |
| 7 | Secure private assignments and reveal |
| 8 | Local speaking workflow |
| 9 | Online speaking, typing and 45-second server timer |
| 10 | Voting and voting timer |
| 11 | Results, scoring and draw handling |
| 12 | Disconnect/reconnect and host transfer |
| 13 | Play More, final leaderboard and Close Room |
| 14 | Security, concurrency and full end-to-end testing |
| 15 | Deployment and subdomain configuration |

Do not generate the entire product in one uncontrolled code-generation pass. Complete one phase, run its tests, fix issues, then continue.

---

# PART R — OPEN DECISIONS THAT MUST NOT BE GUESSED

The following details were not fully resolved. Use the proposed defaults only after the owner approves them.

1. **Multiple-imposter scoring:** The original scoring wording says everyone gets a point except the imposter and the player who gave the imposter's name; if the imposter is not found, the imposter and the player who gave the name get a point. Clarify exactly how this works when there are two or three imposters and multiple voters.
2. **Incomplete multi-vote ballot:** Suggested default: an incomplete ballot does not count.
3. **Disconnected normal player voting:** Suggested default: they remain in the roster and may vote only if they reconnect before the deadline.
4. **Multiple manual setters:** Suggested default: first valid volunteer wins atomically.
5. **Minimum player count:** Suggested default: four players, with imposters fewer than total players.
6. **Host disconnect:** Suggested default: transfer host to an eligible connected player.
7. **Word language:** Suggested first release: English, but design the word database to support more languages later.
8. **Draw scope:** The confirmed draw applies to the active round. Confirm whether the entire game should continue or end if an imposter disconnects; the current working design continues to subsequent rounds.
9. **Spoken turn confirmation in Online Mode:** Suggested control: “Spoken — Next Player”, with the same 45-second deadline.
10. **Local mode network requirement:** Current design assumes Local Mode still uses the internet backend. A truly offline local mode would be a separate architecture and is not included.

Do not silently decide these rules in code. Ask the owner when a decision materially changes gameplay.

---

# PART S — ANTIGRAVITY IMPLEMENTATION PROMPT

Copy the prompt below into Antigravity after placing this specification in the project repository, for example as `GAME_SPEC.md`.

---

## ANTIGRAVITY MASTER PROMPT

You are the senior full-stack engineer, multiplayer systems architect, security engineer and UI/UX designer responsible for implementing the Imposter Word Game described in `GAME_SPEC.md`.

### 1. First task: inspect, do not blindly code

Before changing anything:

1. Inspect the complete existing repository.
2. Identify the framework, language, package manager, folder structure and current implementation.
3. Inspect existing components, routes, database setup, authentication, environment variables and deployment configuration.
4. Identify what is already implemented and what is missing.
5. Read `GAME_SPEC.md` completely.
6. Produce a concise repository audit and implementation plan.
7. Do not overwrite working code or replace the project architecture without a clear reason.
8. Do not assume environment variables, Firebase projects, credentials or services exist. Check safely and report what is missing. Never print secret values.

### 2. Source of truth

`GAME_SPEC.md` is the primary gameplay specification.

- Follow confirmed rules exactly.
- Do not invent gameplay features.
- Do not change Local Mode or Online Mode behaviour.
- Do not reveal imposter identities before the results phase.
- Do not expose private assignments to the host or other players.
- Do not replace the owner's scoring rule with a different scoring system.
- If an unresolved item in Part R blocks implementation, ask the owner a focused question instead of guessing.
- Keep a clear list of confirmed decisions and unresolved decisions.

### 3. Product requirements

Implement a mobile-first real-time multiplayer game with:

- Create Room and Join Room.
- Unique room code and QR joining.
- Individual player phones.
- Player names and waiting lobby.
- Host roster confirmation and settings.
- One, two or three imposters.
- Automatic and Manual word selection.
- Secret word assignment.
- Seven-second private Reveal Word available to every player during speaking.
- Local Mode with no speaking timer and manual Next Player action.
- Online Mode with a 45-second server-controlled turn timer.
- Online typing of exactly one word, submitted by Enter and visible to everyone after submission.
- Online spoken turn confirmation.
- Automatic turn advancement on online timeout.
- One, two or three suspect selections based on imposter count.
- Configurable voting duration with 20-second default.
- Private votes until voting closes.
- Results displayed for seven seconds.
- Scoring based on the finalized owner-approved rule.
- Imposter disconnect causing a draw and one point for everyone.
- Normal-player disconnect and reconnection.
- Host transfer.
- Play More with cumulative session scores.
- Close Room and room-code invalidation.

### 4. Real-time correctness

The backend is authoritative.

- Use server timestamps and server-owned deadlines.
- Never rely on a browser timer to decide whether a turn or vote has expired.
- Use atomic transactions or equivalent concurrency controls for turn completion, voting closure and score updates.
- Make state transitions idempotent.
- Reject duplicate, stale, unauthorized and late requests.
- Ensure all connected devices receive the same public phase, round, active player and deadline.
- Restore the correct state after reconnect.
- Prevent two players from becoming active simultaneously.
- Prevent scoring from running twice.

### 5. Security requirements

- Keep secret assignments in server-protected storage.
- A player can read only their own secret word.
- The host cannot read the imposter list or all assignments.
- Votes remain private until the voting phase closes.
- Clients cannot set scores, roles, deadlines or room phases.
- Validate player identity and room membership on every sensitive operation.
- Revoke kicked player access.
- Rate-limit room-code attempts and sensitive operations.
- Keep credentials and server secrets out of frontend code and Git.
- Implement and test database security rules.
- Do not rely on CSS or client-side conditions to protect secret data.

### 6. UI and UX

Create a polished, responsive, mobile-first interface.

Required screens are listed in Part O of `GAME_SPEC.md`.

- Make touch controls comfortable on phones.
- Keep game instructions clear.
- Display active player and timers prominently.
- Provide clear loading, error, reconnecting, disconnected and room-closed states.
- Avoid visual hints that expose imposters.
- Keep animations restrained and do not delay critical game actions.
- Do not use fake player data in the actual multiplayer flow.
- Any demo mode must be clearly separated from live rooms.

### 7. Engineering quality

- Use TypeScript types for room, player, game, turn, vote, assignment and result models.
- Keep game logic separate from UI components.
- Use small, maintainable modules.
- Validate all inputs on the server.
- Handle loading and error states.
- Avoid duplicated business logic.
- Add unit tests for game rules and scoring.
- Add integration tests for room, turn, voting and reconnection flows.
- Add security tests for private assignments and votes.
- Add end-to-end tests for Local and Online modes.
- Do not leave placeholder buttons that appear functional.
- Do not claim a feature is complete unless it is implemented and tested.

### 8. Cost and free-tier discipline

The owner wants to keep the project free if reasonably possible.

- Prefer existing free-tier services and dependencies.
- Check current provider limits and required billing before selecting services.
- Do not add a paid API or subscription.
- Do not introduce AI word generation into the critical game path; use a curated word-pair database initially.
- Avoid unnecessary polling and excessive real-time writes.
- Use efficient event-driven updates.
- Explain any feature that cannot reliably operate within free-tier limits.
- Never claim hosting or backend usage is unlimited or guaranteed free.

### 9. Development workflow

Work in phases from Part Q.

For each phase:

1. State the phase objective.
2. Inspect relevant existing code.
3. Implement only that phase.
4. Run lint, type checks and relevant tests.
5. Fix errors before continuing.
6. Summarize changed files and behaviour.
7. List tests run and their actual results.
8. Identify remaining risks or blockers.

Do not skip tests. Do not proceed past a critical failing phase without explaining the failure and asking for approval when needed.

### 10. First response required from you

Do not start generating the whole application immediately.

Your first response must contain:

1. Repository audit.
2. Existing stack and architecture.
3. What is already implemented.
4. What is missing compared with `GAME_SPEC.md`.
5. Recommended architecture based on the actual repository.
6. Free-tier and deployment considerations.
7. Phase-by-phase implementation plan.
8. Any blocking gameplay questions from Part R.

After presenting the audit and plan, wait for approval before making major architectural changes or implementing the full game.

---

# END OF DOCUMENT

Use this file as the central game specification. Update it when the owner explicitly changes a gameplay rule. Keep implementation notes and test results in separate documents so the original requirements remain clear.

---

## Confirmed Owner Decisions (Clarifications Resolved)

1. **Multi-round flow (Speaking Rounds):** Each configured round in `speakingRounds` is a full game round consisting of **1 speaking turn per player → Voting → 7-second Results → fresh word pair and newly randomized imposters** (for rounds remaining). After the final round's results, the room transitions to Final Leaderboard.
2. **Catch condition (Plurality / Top-voted):** The top `imposterCount` suspects receiving the most votes (`> 0` votes, unambiguous at cutoff) are considered caught/accused.
3. **Scoring rule (Part R #1):** Standard deduction — when imposters are caught, non-imposters score `+1` point and caught imposters score `0`; when imposters escape, imposters score `+1` point and non-imposters score `0`. Multiple imposters (2 or 3) are scored **once per round** (max `+1` point per player per round).
4. **Imposter Disconnect Draw:** `1` point awarded to every eligible active player for that round; game continues to subsequent rounds (or Final Leaderboard if on the last round).
5. **Defaults Confirmed:** Incomplete voting ballots are not counted (`selectedPlayerIds.length === imposterCount` required); disconnected normal players remain in the roster and may vote if they reconnect before the voting deadline.
