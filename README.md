# Family Game Night 🔨🎡

A Kahoot-style live auction for up to 100 players. Players scan a QR code, choose a nickname of up to 10 characters, and bid from their phones. The host runs everything from one control screen.

## Setup: NO installs needed (recommended)
Everything happens in your web browser. **You do NOT need to install Node.js or anything else.** Render's free plan runs the game on its computers, and phones can join from any Wi-Fi or cell data.

### Step 1: Unzip
Double-click **auction-night.zip** (on Windows: right-click, then **Extract All**). Open the **auction-night** folder. Inside you should see exactly this:

```
home.html
host.html
package-lock.json
package.json
play.html
README.md
render.yaml
server.js
sfx.js
tv.html
```

### Step 2: Upload to GitHub
1. Sign up or log in at **github.com**.
2. Click **New** (or **+**, then **New repository**). Name it `auction-night` and click **Create repository**.
3. Click the link **"uploading an existing file"**.
4. Go back to the open **auction-night** folder. Select **everything inside it** (Ctrl+A on Windows, Cmd+A on Mac), all 10 files, and drag them onto the GitHub page.
   - Drag what's **inside** the folder, **not** the auction-night folder itself.
5. Wait until every file appears in the list, then click **Commit changes**.
6. **Check:** the first page of your GitHub repository should show all 10 files, including `server.js`, `play.html` and `host.html`. If you instead see a single folder called `auction-night`, see "Fixes" below.

### Step 3: Deploy on Render
1. Go to **render.com** and choose **Sign in with GitHub**.
2. Click **+ New**, then **Web Service**, and pick your **auction-night** repository.
3. Make sure **Instance Type** is **Free**, then click **Deploy Web Service**.
4. Wait 2 to 5 minutes until it says **Live**. You don't need to set a host key in Render.

### Step 4: Your one link
1. In Render, click your service. Your link is near the top, under the name, and ends in **.onrender.com**.
   - **Copy it exactly as shown, including the letters and numbers before .onrender.com** (for example `auction-night-x7k2.onrender.com`). Without them you reach a different site.
2. Open that link. You'll see two big buttons:
   - **📺 TV screen:** open this on the TV. Click **⛶ Full screen** at the top right to hide your browser tabs (or press **F**).
   - **🎛️ Host controls:** for you. The first time, create your host key (tap **👁 Show** to see what you type). Your browser remembers it after that.
3. **Players** scan the QR code on the TV. No app needed, and Wi-Fi or cell data both work.

### QR codes and game rooms
- **New game** (Auction Night) starts rounds back at 1 and clears money and sold items. Everyone stays in the same room with the same QR code.
- A new room and QR code are made only when you **🔒 Log out** (or if the free server restarts).

### Final results
When you press **End game**, the TV shows a podium of whoever **won the most items**, then 2nd and 3rd. Ties go to whoever has more money left.

### Fixes
- **Your GitHub repository shows one folder called auction-night:** you can leave it. In Render, open your service, click **Settings**, find **Root Directory**, type `auction-night`, and save. Then click **Manual Deploy** and choose **Deploy latest commit**.
- **Forgot your host key:** in Render, open your service, click **Manual Deploy**, then **Restart service**. This resets the game, and you can create a new key on the host page.
- **Host page says the key is wrong on another device:** type the key you created. Tap **👁 Show** to see what you're typing.
- **Deploy failed:** in Render, open your service and click **Logs**. Send a screenshot of the red error lines to Claude.

Good to know about the free plan:
- It **goes to sleep after 15 minutes without any visitors**. Open the TV screen a couple of minutes before game night to wake it up. The first load can take up to a minute.
- Once people are playing, the traffic keeps it awake.
- Render says it may restart free apps at any time. That's rare, but a restart clears the game (players and money). If it happens, everyone rescans and you set the money again.
- Only people who can see the QR code on the TV can join, so it stays "in the room."

---

## Alternative: run it on your own laptop (requires installing Node.js)
Only use this if you'd rather not use Render. Everyone must be on your Wi-Fi.

### Setup (one time, about 5 minutes)
1. Install **Node.js** (version 18 or newer, the "LTS" download) from https://nodejs.org
2. Unzip this folder, open a terminal in it, and run:
   ```
   npm install
   ```

### Game night on your laptop
1. Connect your laptop to the **same Wi-Fi** your family's phones are using.
2. In the folder, run:
   ```
   npm start
   ```
3. The terminal prints two links:
   - **HOST link** (includes your secret key): your control panel. Keep it on your laptop.
   - **TV link** (`/tv`): the big screen for the room. Open it in a second browser window on the TV, or use the **📺 Open TV screen** button on the host panel and drag that window to the TV. Click once to turn on sound and full screen. Press **F** to toggle full screen and **M** to mute.
   - Windows: if a firewall prompt pops up, click **Allow** (Private networks).
4. Everyone scans the QR code on the host screen, types a nickname, and joins.
5. Press **Start game**, then give out money under "Everyone's money", for example "Set everyone to $500".

## Four games, one link
Open your link and you'll see **Family Game Night** with:
- **📺 Open the TV screen:** open this on the TV once. It switches games on its own.
- **🔨 Auction Night host controls:** the auction (needs your host key). Opening it puts the auction on the TV.
- **🎡 Spin the Wheel host controls:** opening it puts the wheel on the TV.
- **🅱️ Bingo host controls:** opening it puts Bingo on the TV.
- **🎲 Random Picker host controls:** opening it puts the picker on the TV.

**The TV follows you.** Whichever host screen you're on (or switch to) is what the TV shows. Going to **🏠 Home** puts a Family Game Night welcome screen on the TV (only from the host's device). The TV also starts on that screen.

**One host key for every game.** Log in once on a device and all three host screens open without asking again. Each host screen has a **🔒 Log out** button. **Logging out closes the game room:** everyone is removed, the games reset, and the TV gets a new QR code for the next room (wheel prizes are kept). It also locks the host controls on that device.

Each host screen also has a **📺 Show this game on the TV** button if you want to switch back.

## 🎡 Spin the Wheel
- Add up to **30 prizes** (30 characters each). Paste a list, one per line, to add many at once. ✕ removes one, **Clear all prizes** removes everything.
- Optionally type **Who's spinning?**, then press **🎡 SPIN!**
- The TV shows the wheel spinning with clicking sounds, then lands on a prize with a fanfare and confetti: "🎁 Starbucks $10, 🎉 Tío Beto wins this prize!" That prize is **taken off the wheel automatically**.
- The **Prizes won** list keeps track of which prizes are gone and who won them.
- Players' phones aren't needed for the wheel. Anyone already in the auction sees "Watch the TV" until you switch back.
- Sounds play on the TV. The wheel host screen has a **🔇/🔊 Sound** button if you want sound there too.
- Your prize list is remembered in your browser. If the free server restarts, a **↩ Put back my last prizes** button appears.

## 🅱️ Bingo
Players use their own bingo cards; you call the numbers from **🅱️ Bingo host controls**.
- **🆕 New game** starts Bingo back at round 1.
- **🔄 Start a new round:** puts all 75 numbers back (B 1–15, I 16–30, N 31–45, G 46–60, O 61–75) and shuffles them.
- **How to win:** pick **5 in a Row**, **4 Corners**, **Full Card**, **Letter H**, or **✏️ Custom**: tap squares on the little card to draw any pattern you want, and name it if you like (for example "Letter T"). The TV shows an example card so everyone knows what to look for.
- **📣 Call next number** (or press the space bar): picks a random number that hasn't been called. The TV shows it big, lights it up on the 75-number board, and says it out loud ("B… 7").
- **Say each number: Off / 1× / 2× / 3×:** how many times the TV says each number. Off means silent.
- **Pause between reads:** 0.5, 1, 1.5, 2, 2.5 or 3 seconds between each time the number is said.
- **🇲🇽 Also say it in Spanish:** reads each number in English and Spanish ("B 7" / "be siete"). Choose **English first, then Spanish** (B 7, B 7 → be siete, be siete) or **Take turns** (B 7 → be siete → B 7 → be siete). The 1×/2×/3× setting applies to each language. Switch it off anytime. Tip: Chrome on the TV computer has a good built-in Spanish voice; test it once before game night.
- **🤖 Automatic calling:** pick the pause after each number (**1, 2, 3, 4 or 5 seconds**) and press **▶ Start automatic**. The first number is called right away. Each number is read out completely (however many times you chose), then the app waits your pause and calls the next. A countdown shows on the TV and your screen. **⏸ Pause automatic** stops everything right away, even in the middle of reading a number. **▶ Continue automatic** re-reads that number if you paused mid-read, or calls the next one if it had finished. You can call numbers by hand anytime. It pauses itself when you press BINGO! and when a new round starts.
- **🔁 Say it again** repeats the last number. **↩ Undo last call** takes back a number called by mistake.
- **🎉 BINGO!:** after you check the card, press it (type who won if you like). The TV plays the fanfare with confetti.
- **🎉 BINGO!** stops the reader right away. **↩ Oops, not a Bingo! Back to the game** returns to the same game with all called numbers kept; if the reader was cut off mid-number it says that number again, and if automatic calling was on it picks back up. Calling the next number also continues the game.
- The TV's voice uses the browser's built-in speech. Click the TV screen once when you open it so sound is allowed.

## 🎲 Random Picker
A separate game with its **own QR code and its own list of people** (not shared with Auction Night).
- Everyone scans the Random Picker QR code on the TV and types a nickname (10 characters plus up to 2 emoji). After that their phone just says "You're in!" and they can close it. They stay in the game until you pause or remove them.
- Choose how many to pick: **1, 2, 3, 4, 5** or type any number. Then press **🎲 PICK!** (or the space bar).
- The TV flashes through the names (as many boxes light up as people you're picking), then reveals who was picked with confetti.
- **Who can be picked again?** Choose one:
  - **🎲 Anyone, every time:** totally random.
  - **💤 Not twice in a row:** whoever was just picked sits out the next pick, then they're back in. The TV dims them with 💤.
  - **✅ Never twice:** skips everyone already picked until you press **Clear picks**.
- **Add people yourself** with the "Add a person by name" box (for anyone without a phone; paste a list to add many). They can always be picked.
- **⏸ Pause / ▶ Unpause:** take someone out of the game for now without logging them out. Paused people leave the TV and can't be picked; their phone says they're taking a break. **Pause all / Unpause all** swap groups quickly.
- **✕** removes someone completely.

## Updates
When a new version of the app is published, every open screen (TV, host screens, phones) refreshes itself automatically. On the TV, click once afterward to turn the sound and full screen back on (browsers require a click).

## The TV screen
- **Lobby:** a big QR code plus a wall of every player's name and money, which grows as people join.
- **During a round:** the item, the price, the timer, and every player's name tile with their money. Whoever locked the bid lights up **bright green**. They stay green after you raise the price, until someone else takes the new bid.
- The name tiles resize automatically to fit 1 to 100 players.
- **After a round:** a "SOLD!" flash with confetti, then a **winner screen** showing the winner, what they won, the price, and the money they have left. It stays up until you start the next round.
- **Game over:** a podium for the top 3 and final standings.
- **Sounds:** join pops, a lock-in ding, a raise whoosh, countdown beeps for the last 5 seconds, a buzzer, a triple gavel and fanfare for SOLD, and a finale for the end of the game.

## Running an auction
- In **Set up round N** (left side, under Everyone's money), type an item name (optional) and a starting $ amount, and pick a timer: **No timer, 30 sec, 1 min, 3 min, 5 min**, or a custom time like `2:30` or `45` (seconds). Then press **Start round**. You can fill in the next round while the current one is going. **Start round** always works; if a round is still open it asks first, then ends that round with no winner.
- Players see the price and a big **BID** button. The **first tap wins the lock**, and bidding closes for everyone else.
- To reopen bidding at a higher price, press **+5 / +10 / +15 / +20**, enter a custom raise, or set an exact bid. The player who locked in last keeps holding at their price until someone else bids.
- Press **SOLD** to award the item. The winner's money is deducted automatically.
- **🔨 SOLD** is always clickable, so you can end a round early. With a bid locked in, it sells to that player; with no bids yet, it offers to end the round with no winner.
- **↩ Oops! Back to this round** appears after a round ends. It undoes SOLD (the money goes back to the player) or an early end, and bidding picks up where it was, timer included.
- **Cancel round** ends a round with no winner.
- **Timer controls during a round:** **+30 sec**, **+1 min**, a custom amount, or **⏸ Pause timer** / **▶ Resume timer**. Pausing keeps the time that's left, and players can still bid while it's paused.
- **Final 5 seconds:** nobody can bid. Phones show "bidding is closed", the TV counts down with beeps, and phones buzz.
- **When time runs out:** the item automatically sells to whoever is holding the bid. If nobody bid, the round ends with no winner.
- Keyboard shortcuts on the host screen: keys `1` to `4` raise by 5, 10, 15 or 20, and `S` sells.

## Rules built in
- Up to 100 players. Nicknames can have up to 10 characters (letters, numbers, spaces; accents like é and ñ are fine) PLUS up to 2 emoji, and must be unique.
- **Add players by name** on the host screen for people without a phone (📵). Use the **🔨 Bid** button next to their name to bid the current price for them. **✕** removes anyone.
- Players can't bid more money than they have.
- During a round, each phone shows live what that player would have left if they win ("💰 Win at $40 → $60 left · Only paid if you win"). When someone else locks the bid, the other phones show "💰 You still have $100".
- No bids are accepted in the final 5 seconds of a timed round.
- **Let the winner bid again** switch (host screen, under the price): OFF by default, so whoever locked in must wait until someone else bids. Turn it ON to let the current winner bid again after you raise the price.
- If the host raises the price at the same moment a player taps, that tap is rejected. Nobody gets charged a price they didn't see.
- If a phone locks or refreshes, the player reconnects automatically and keeps their money.

## Host money tools
- **Set everyone to / Give all / Take from all**: changes everyone's money at once.
- **Player list**: type an amount in the small box, then press **+** to give, **−** to take, or **=** to set exactly. **✕** removes a player.
- **New game**: resets money and sold items. You can keep the same players or have everyone rejoin.

## Optional settings
- `PORT=4000 npm start`: use a different port.
- `HOST_KEY=MYKEY npm start`: pre-set the host key instead of creating it on the host page.
- `PUBLIC_URL=https://your-domain npm start`: if you host it online, for example on Render, this makes the QR code point to that address.

Note: game data lives in memory. Restarting the server starts a fresh game.

### Host screens fit your screen
On a laptop or desktop, the Bingo and Spin the Wheel host screens stretch to fill the whole window, with no page scrolling and no empty space. The wheel and the Bingo ball and board grow on bigger screens and shrink on smaller ones. A long prize list scrolls inside its own box. The Random Picker host shows only the last 3 picks.

**Going Home (or switching to another game) pauses the game you left:** Bingo's automatic calling pauses (press ▶ Continue automatic to carry on; a number that was cut off is read again), and a running Auction Night timer pauses (press ▶ Resume timer).

In Bingo, if you press 🎉 BINGO! while a number is being read, both ↩ Oops and ▶ Continue automatic read that same number again before carrying on.

### Not enough money
A player can only bid what they have. If the current bid is more than their money, the BID button turns grey and says "Not enough 💰", and the server refuses the bid even if someone tries to force it. Players who can bid see one short line under the button: "→ $X left if you win". Their money is always shown at the top of the phone.

### Spin the Wheel: special slices
Under the prize list on the host screen, **Special slices** adds two kinds of slices:
- **⏭ Skip a turn** (bright red)
- **🦹 Steal a prize** (black)

Set how many of each (1 to 5) and switch each one on or off. Then choose whether they **Stay on the wheel** all game or **Come off when they land**. A landed special isn't a prize, so it's never added to Prizes won. **Steal a prize can't land until someone has won a real prize.**

**Clear all prizes** empties the wheel completely, including the last spin still showing. **Prizes won** fills its whole column on the host screen, with the text size adjusting to fit. On the TV it scrolls slowly in a loop when the list is longer than the box.

After a spin lands, the TV shows the result until you press **🎡 Back to the wheel** on the host screen (or just press SPIN again).

**Prize colors** (dropdown under the prize box): 🌈 Rainbow, 🎲 Random, or one color (green, blue, purple, pink, orange, yellow, teal). With one color, slices alternate light and dark shades so they're easy to tell apart. Special slices always stay red (Skip a turn) and black (Steal a prize).

**Random Picker:** the TV never shows who can't be picked (no 💤). The shuffle flashes over everyone in the game, including people sitting out, so it stays a surprise. Who's sitting out is only shown on the host screen.

### Log out and Remove everyone
**🔒 Log out** on any host screen logs out every host screen that's open, on this device and others, and clears the saved key. Next time, enter your host key again.

**🗑 Remove everyone** (Auction Night, next to Players; Random Picker, next to Pause all / Unpause all) clears every name but keeps the same QR code, so people can scan and join again. In Auction Night, end or cancel the round first.

### Give or take money from several players at once (Auction Night)
Check the box next to each player (or tap their name), or use **Select all**. Type the amount in the box next to Search, then press **+ Give**, **− Take** or **= Set** to change everyone checked at once. They stay checked so you can repeat it; **Uncheck** clears them. Select all checks everyone shown, so search first to check a group (for example everyone with "Tía").

### ⚖️ Fair play rules (Auction Night, host only)
In the left column under the round setup:
- **Last winner sits out:** whoever won the last round can't win the next one.
- **Limit wins per person** (1 to 5): once someone has won that many, they can't win again.
- **🚫 next to a player:** block them from winning one round (the current one if a round is running, otherwise the next). Tap again to unblock.

Blocked players show in red on the host screen with the reason. **Phones and the TV never show it:** a blocked player's phone looks normal, and if they tap BID it just says "Bid didn't go through — try again". If you use 🔨 Bid for a blocked player, the host screen tells you why it didn't go through.

The pause after each number is now steady: the TV checks whether the voice is still talking instead of waiting for a "finished" signal that Chrome sometimes never sends. If the TV has no Spanish voice, it reads English only (the host screen warns you), instead of an English voice mangling the Spanish.

**Bingo voice settings** (host screen, Say each number): **Voice speed** 1× Regular or 1.5× A little faster. **Pause between reads** and the automatic-calling **pause after each number** are each 0.5, 1, 2 or 3 seconds.

**The wheel stays loaded.** Going Home or playing another game never clears it. The host screen also keeps a copy on your device: if the app restarts (Render's free plan puts it to sleep after about 15 minutes with nobody connected, and updates restart it too), opening Spin the Wheel's host screen puts your prizes, prizes won, colors and special slices back automatically. The wheel only empties when you press **Clear all prizes** or **🔒 Log out**.
