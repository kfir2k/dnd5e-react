# Party Table: setting up Firebase

The Party Table lets everyone at the game see each other's live stats: HP, AC, conditions, concentration,
spell slots and the like. The binder itself stays on GitHub Pages. A free Firebase **Realtime Database** passes
the small party cards between devices.

You do this once, in about 15 minutes. Until it's done the **⚔ Table** button stays hidden and nothing else
changes.

## What is shared, and what isn't

- **Shared:** only a small card for each player at the table: name, class, race, HP, AC, initiative, speed,
  passive scores, spell save DC, slots left, conditions, concentration, inspiration, death saves, and a 64 px
  portrait thumbnail.
- **Also shared, once the database rules are up to date** (see Housekeeping): save bonuses, darkvision, resistances and
  stress. The DM Screen shows them. With the older rules everything else keeps working, and these show as "?".
- **Never shared:** notes, backstory, inventory, or anything else on the sheet.
- **How long it's kept:** a card is deleted when its player leaves the table or closes the binder.
- **Tables expire:** after 24 hours a table can no longer be read or joined.

- **Never put in Firebase:** the DM's maps and pictures. They go straight from the DM's device to the players' (see
  "The DM's live map").

## 1. Create the project (free plan)

1. Go to <https://console.firebase.google.com> and click **Create a project**. Any name works, for example
   `dnd-binder-table`.
2. Google Analytics is not needed, so you can turn it off.
3. The project starts on the free **Spark** plan. **Leave it there.** See "Never billed" below.

## 2. Turn on anonymous sign-in

Players don't need accounts. Each device signs in anonymously, which lets the database tell devices apart.

1. **Build → Authentication → Get started**.
2. In **Sign-in method**, choose **Anonymous**, switch it on, and click **Save**.
3. In **Settings → Authorized domains**, click **Add domain** and add your GitHub Pages domain, for example
   `yourname.github.io`. Keep `localhost` for testing.

## 3. Create the database and paste the rules

1. **Build → Realtime Database → Create Database**.
2. Choose a location (Belgium, `europe-west1`, is closest to Israel).
3. Start in **locked mode**.
4. Open the **Rules** tab and replace everything there with the contents of
   [`database.rules.json`](../database.rules.json) from this repository. Click **Publish**.

The rules make sure that:
- only a signed-in binder can read or write;
- each player can change **only their own card**;
- only the DM who opened the table can show the players anything (the round, effects, whose turn it is, a map);
- nobody can list or browse tables, so a table is found only by its code;
- only a card of the expected shape and size is accepted;
- a table more than 24 hours old can't be read or joined.

## 4. Connect the binder to the project

1. Go to **Project settings** (the gear icon) → **General → Your apps**, then click the web icon **`</>`**.
2. Give the app a nickname. **Don't** tick Firebase Hosting, because GitHub Pages hosts the binder.
3. Firebase shows a `firebaseConfig` block. Copy these five values into
   [`src/party/firebaseConfig.ts`](../src/party/firebaseConfig.ts):
   `apiKey`, `authDomain`, `databaseURL`, `projectId`, `appId`.
4. Commit and push. The next GitHub Pages deploy shows the **⚔ Table** button.

These values are **not passwords**. Every Firebase website sends them to the browser. Your data is protected by
the rules from step 3 and the key restriction in step 5.

## 5. Lock the key to your site

1. Open <https://console.cloud.google.com/apis/credentials> with the same project selected.
2. Open **Browser key (auto created by Firebase)**.
3. Under **Application restrictions**, choose **Websites** and add:
   - `https://yourname.github.io/*`
   - `http://localhost:*/*` (for testing)
4. Under **API restrictions**, choose **Restrict key** and tick **Identity Toolkit API** and **Token Service
   API**. Click **Save**.

A copy of the binder on any other website can no longer use your key.

## Never billed

- **No card, no charge.** The Spark plan has no billing account, so Google cannot charge you. When a free limit
  is exceeded, Firebase stops serving instead of billing:
  - **Too much data in a month:** the database switches off until the next month.
  - **More than 100 devices connected at once:** new devices are refused, while those already connected keep
    working.
- **The one rule: never click "Upgrade" / "Blaze".** That is the only step that turns billing on. Nothing in
  the binder needs it.
- **How much a session uses:** a card is about 1–2 KB. A six-player, four-hour session uses roughly 20–30 MB,
  against a free allowance of about 10 GB a month. Maps and pictures add nothing: only a few KB per player, to connect
  the devices.
- **Checking usage:** you can see it any time under **Realtime Database → Usage**.
- **If the table ever stops:** the Table panel says *"The table is unavailable right now"*. The character sheet
  keeps working exactly as before.

## Optional, later: App Check

**Build → App Check** with reCAPTCHA v3 makes Firebase accept requests only from your real site. It needs a
small code change in the binder; ask for it if you want it.

## Housekeeping

The last player to press **Leave table** deletes the table. If everyone just closes the binder instead, the table
leaves behind a timestamp of about 30 bytes, which stops working after 24 hours. You can delete leftovers any
time in **Realtime Database → Data**.

**Whenever `database.rules.json` changes in this repository, paste it into Realtime Database → Rules and click
Publish again.** The console doesn't pick it up from GitHub by itself.

## The DM

Open the **DM Screen** from the character list and tap **Connect players**. The DM can open the table or join with the code.
No character of the DM's appears at the table. While the DM is connected the table also stays open if every player leaves for
a moment.

When the **DM opened the table** (not just joined it), each player's **Combat** tab shows the DM's round and the effects the
DM put on that player. In the new design it also says when that player's own turn starts, which brings back their action and
counts down their durations. No monsters, HP, notes or turn order are ever sent, and nothing changes on a player's screen while a hidden
creature acts. The DM can keep a single effect
secret, or switch it all off in the party window. This needs the current database rules (see Housekeeping). Knowing the table
code is not enough to do it: the rules accept only the device that opened the table as DM.

## The DM's live map

On the **DM Screen** tap **Map** and add a picture (choose it, drop it on the window, or paste it). A new map starts fully covered, with
**Reveal** already in hand: drag over what the players may see. **Share with players** does the rest. If no table is open it opens one and
shows the link, code and QR to send. Covered areas are painted black on the DM's device before anything is sent, so they can't be found in
what the players receive; **Preview** shows the map as they see it.

**The picture doesn't pass through Firebase.** It goes straight from the DM's device to each player's (WebRTC, as in a video call), in squares, and
only the squares that changed. Firebase carries a short text each way so the devices can find each other, and it is deleted as soon as they have.

- **Everyone should be on the same Wi‑Fi.** Home networks normally let devices talk to each other. Guest, café, school and office networks often don't,
  and a phone on mobile data may not get through.
- **The DM's device has to stay open and awake.** If it sleeps, the players keep the last map they saw, and it goes on when it wakes.
- **Size:** a map is kept at up to 16 megapixels (4096 × 4096, or about 5400 × 3000), the most an iPad's browser can draw as one picture; a
  larger file is shrunk to that. Maps added before this were shrunk to 2400 px: use **Change picture** to have them sharper. The
  sharing panel says so when a map is small.

**If a player doesn't get the map:** the Live key says so beside their name ("Can't be reached"), and their own map window offers **Try again**.
Check, in this order: the same Wi‑Fi (not the guest one, no VPN); their binder is up to date (the
last line of Settings says the same build as yours; if not, close it and open it again); the current database rules are
published. If the DM sees "The table didn't accept the map", it is the rules.

- **Hold a finger on the map, or right-click it**, to point at that spot, call everyone to it, or put a pin there. A pin is the DM's alone until
  **Players see it** is ticked.
- **The Live key** opens everything else: a message or a picture for the players, who is at the table, the invite, **Stop sharing**, and three
  settings: open the map on their screens (on), their view follows mine (off), players see new pins (off).
- With a keyboard: **V** move, **R** reveal, **C** cover, **Ctrl+Z** undo, **+ − 0** zoom and fit.

Players see the map open by itself; someone who is typing or has a window open gets a notice instead. They can look around freely, and come back to
the DM's view with one tap. A red dot on their Map button says that a map is being shown. This needs the current database rules (see Housekeeping).

## How the group uses it

1. One person taps **⚔ Table → Open a table**.
2. Everyone else joins by:
   - clicking the **invite link** (from **Copy invite link** or **Share**), which is easiest on a PC;
   - typing the **6-character code** into **Join a table**;
   - scanning the **QR code**.
3. On the **Combat** tab a small pill in the bottom-left corner (bottom-right in Hebrew) shows every player — portrait in an HP ring, and their HP. Tap
   it or swipe it up for the full cards (AC, passives, slots, conditions, concentration); swipe down, tap outside
   or press Escape to lower it.
4. Each player's binder joins with the character that is open. To bring a different character, pick it in
   **Characters** first.
5. On an iPhone or iPad with the binder saved to the home screen, **type the code**. A scanned link opens
   Safari, which doesn't have the characters saved in the home-screen app.
