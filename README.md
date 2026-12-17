# Entrepreneurship Exam Simulator

Practice and exam simulator built from the 33 summary slides. Plain HTML, CSS and JavaScript.

## Put it online with GitHub Pages (free)

You only need a browser. With a free GitHub account the repository must be **public**, so anyone with the link can see the questions.

1. Sign in at https://github.com (create an account if you don't have one).
2. Click **+** at the top right, then **New repository**.
3. Name it, for example, `exam-sim`. Choose **Public**. Click **Create repository**.
4. On the next page, click the link **uploading an existing file**.
5. Open the app folder on your PC. Select **everything inside it**, including the `icons` folder, and drag it all onto the page. `index.html` must be at the top level, not inside another folder.
6. Wait until all files are listed, then click **Commit changes**.
7. Open **Settings**, then **Pages** in the left menu.
8. Under **Build and deployment**, set Source to **Deploy from a branch**. Choose branch **main** and folder **/ (root)**. Click **Save**.
9. Wait 1-2 minutes and refresh the page. Your address appears at the top: `https://YOUR-NAME.github.io/exam-sim/`

## Install it on your devices

Open the address once while online. After that it also works offline.

- **iPhone / iPad:** open it in **Safari**, tap **Share**, then **Add to Home Screen**. Open the new icon once while online.
- **Android:** open it in **Chrome**, tap the **⋮** menu, then **Add to Home screen** or **Install app**.
- **Windows:** open it in **Chrome** or **Edge** and click the install icon in the address bar.

Progress is saved separately on each device. On iPhone, the installed app and Safari also keep separate progress, so use one of them.

## Change the questions

Edit `questions.js`. The instructions are at the top of that file.

On GitHub: open `questions.js`, click the pencil icon, make the change, click **Commit changes**. The new version shows up after a minute or two, the next time you open the app online.

If the app stays empty after an edit, there is probably a missing comma or quote in the last change.

## Files

| File | What it does |
|---|---|
| `index.html`, `styles.css`, `app.js` | Screens, design and behaviour |
| `core.js` | Grading and choosing questions |
| `questions.js` | Question bank |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline use and installing |
