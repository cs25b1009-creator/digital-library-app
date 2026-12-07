# Setup and run on your computer

The app is a Node.js server (server.js). It has no npm or pip dependencies.
Choose ONE option.

## Option 1 - Node.js installed normally (simplest)
1. Install Node.js 18 or newer from nodejs.org. Check:  node --version
2. Open a terminal in this folder (the one with server.js).
3. Run:  node server.js
4. Open http://localhost:3000

## Option 2 - Python virtual environment (uses requirements.txt)
Needs Python 3.8+ and internet for the first setup.

Windows (PowerShell or Command Prompt):
    python -m venv venv
    venv\Scripts\activate
    pip install -r requirements.txt
    nodeenv -p --node=20.11.1
    node --version
    node server.js

Mac / Linux:
    python3 -m venv venv
    source venv/bin/activate
    pip install -r requirements.txt
    nodeenv -p --node=20.11.1
    node --version
    node server.js

Next time, only activate the venv and run node server.js.
If nodeenv gives trouble on Windows, use Option 1.

## Open it
- Computer: http://localhost:3000
- Phone on the same Wi-Fi: the address printed in the terminal (http://192.168.x.x:3000)

## Logins
- Admin:  admin@library.local / admin123
- Reader: reader@library.local / reader123

Set your own admin login BEFORE the first run (when the data folder does not exist yet):
    Windows PowerShell:  $env:ADMIN_EMAIL="you@example.com"; $env:ADMIN_PASSWORD="yourpass"; node server.js
    Mac / Linux:         ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=yourpass node server.js

## Useful
- Stop the server: Ctrl+C.  Leave the venv: deactivate
- Different port:  PORT=4000 node server.js  (PowerShell: $env:PORT=4000; node server.js)
- All users and uploaded books are in the data/ folder. Delete data/ to reset everything.
- First load needs internet (PDF and page-flip libraries come from a CDN).

## Troubleshooting
- "node is not recognized": Node.js is not installed or the venv is not activated.
- "EADDRINUSE": the port is busy; use a different PORT.
- Phone cannot open the address: same Wi-Fi? Allow Node.js through the computer firewall.

## Run in VS Code
The app is a Node.js server, so do NOT use Live Server, "Open with Live Server" or "Run Python File" on index.html. Without the server the login and library cannot work.
1. File > Open Folder... and choose the digital-library-app folder (the one that contains server.js).
2. Open the terminal: Terminal > New Terminal (or Ctrl+`).
3. Run:  node server.js     (or:  npm start)
4. Ctrl+Click the http://localhost:3000 link, or open it in the browser.
Shortcut: open server.js and press F5 (a launch setting is included in .vscode/launch.json).
If VS Code says "node is not recognized": install Node.js, then close and reopen VS Code. With the venv option, activate the venv in the VS Code terminal first.

## Change the admin login
Default admin: admin@library.local / admin123 (anyone who reads this guide knows it, so change it).

Method 1 - before the first run (data folder does not exist yet):
    Windows PowerShell:  $env:ADMIN_EMAIL="you@example.com"; $env:ADMIN_PASSWORD="yourpass"; node server.js
    Mac / Linux:         ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=yourpass node server.js

Method 2 - any time (recommended if you already ran the app):
    1. Stop the server (Ctrl+C).
    2. node set-admin.js you@example.com YourNewPassword "Your Name" --remove-default
    3. Start the server again and sign in on the Admin tab with the new email and password.
   (--remove-default deletes the built-in admin@library.local account. Leave it out to keep it.)

Method 3 - start fresh: delete the data folder, then use Method 1. This erases all users and uploaded books.

An admin can also make any other user an admin from Admin > Manage users.

## Do I need Wi-Fi / internet?
- Local run: the phone must stay connected to the SAME Wi-Fi (or hotspot) as the computer for as long as it uses the app. If it disconnects, pages stop loading.
- Without sharing Wi-Fi: host the server online (see Digital-Library-APK-Guide.pdf, Step 0). The phone then uses mobile data and the computer can be off.
- Quick public link from your computer (computer must stay on and online):
      cloudflared tunnel --url http://localhost:3000
  It prints an https://....trycloudflare.com address that opens on any phone. (Install cloudflared first: winget install --id Cloudflare.cloudflared, or brew install cloudflared.)
- No internet at all: run  node get-libs.js  ONCE while online (saves the PDF and page-flip libraries into public/libs), then use your computer's own hotspot or any shared network. The app then needs no internet.
