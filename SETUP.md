# GK Technique: putting the site online

This folder is the complete GK Technique website. It runs on three services:

- **Firebase** (by Google): coach accounts, the session library, private drafts and tactics boards, and uploaded files.
- **Netlify**: hosts the website and runs the small AI drafting function.
- **Anthropic**: the Claude API that powers AI drafting.

Plan on about an hour the first time. You don't need to write any code. You will copy a few values into two files and click through some settings pages.

**What it costs**

- **Firebase:** free for a program this size. File uploads need the pay-as-you-go *Blaze* plan, which has a free allowance; expect $0 a month unless thousands of files are uploaded.
- **Netlify:** free plan.
- **Anthropic API:** pay as you go, typically a few cents per AI draft. You can set a monthly spending limit.
- **Domain:** about $10–20 a year.

---

## 1. Create the Firebase project

1. Go to **console.firebase.google.com** and sign in with a Google account.
2. Click **Create a project** and name it, for example `gk-technique`. Google Analytics is optional; you can turn it off.
3. In the left menu open **Build → Authentication → Get started**. Under **Sign-in method**, enable:
   - **Google**: pick a support email, then save.
   - **Email/Password**: turn on the first switch only, then save.
4. Open **Build → Firestore Database → Create database**. Pick a location near you, for example `us-east1`, and start in **production mode**.
5. Open **Build → Storage → Get started**. Firebase will ask you to upgrade to the **Blaze** plan. Do it, add a card, and set a **budget alert** (for example $5) when it offers. Then create the bucket in the same location as Firestore.

## 2. Connect the site to Firebase

1. In Firebase, click the **gear icon → Project settings**. Under **Your apps**, click the **</>** (Web) icon, give it a nickname, and register it. You don't need Firebase Hosting.
2. Firebase shows a `firebaseConfig` block. Open **`config.js`** in this folder and replace each `PASTE_...` value with the matching value from that block.
3. In the same **`config.js`**, set `ownerEmail` to **the email you will sign in with** as the program owner. If you will use Google sign-in, use that Google address.

## 3. Add the security rules

These rules decide who can do what. For example, only you can verify coaches or delete sessions, and each coach's drafts are private to them.

1. Open **`firestore.rules`** in this folder and replace `you@example.com` with your owner email, the same one as in `config.js`.
2. In Firebase, open **Firestore Database → Rules**, delete what's there, paste in the whole contents of `firestore.rules`, and click **Publish**.
3. Open **Storage → Rules**, paste in the whole contents of **`storage.rules`**, and click **Publish**.

## 4. Get an Anthropic API key (for AI drafting)

1. Go to **console.anthropic.com**, create an account, and add billing under **Plans & Billing**.
2. Under **Limits**, set a monthly spend limit you're comfortable with, for example $20.
3. Open **API keys → Create key**. Copy it and keep it private; you'll paste it into Netlify in the next step.

The key never goes into the website files. It lives only on Netlify, and only signed-in coaches can use AI drafting.

## 5. Put the site on Netlify

The AI function needs Netlify to *build* the site, so use one of these two ways rather than drag-and-drop:

**Option A: GitHub (easiest to update later)**

1. Create a free account at **github.com**. Make a new repository, for example `gk-technique`, and upload everything in this folder. Use **Add file → Upload files** and drag the whole folder contents in, including the `netlify` folder.
2. Go to **app.netlify.com**, sign up, and choose **Add new site → Import an existing project → GitHub**. Pick the repository and click **Deploy** with the default settings.

**Option B: Netlify CLI (from a computer terminal)**

1. Install Node.js, then run `npm install -g netlify-cli`.
2. In this folder run `netlify deploy --prod` and follow the prompts to create a new site.

**Then, for either option:**

3. In Netlify open **Site configuration → Environment variables** and add:
   - `ANTHROPIC_API_KEY`: your key from step 4.
   - `FIREBASE_API_KEY`: the `apiKey` value from `config.js`.
   - `ANTHROPIC_MODEL` (optional): defaults to `claude-sonnet-5-5`.
4. Open **Deploys → Trigger deploy → Deploy site** so the function picks up the keys.
5. Netlify gives you an address like `gk-technique.netlify.app`. In **Firebase → Authentication → Settings → Authorized domains**, click **Add domain** and add that address. Without this step, sign-in won't work.

## 6. Get your own domain

1. In Netlify open **Domain management → Add a domain**. You can buy one right there, for example `gktechnique.com`, which sets everything up automatically. If you buy it elsewhere (Namecheap, Google Domains, GoDaddy), follow Netlify's instructions to point it at the site.
2. Netlify turns on HTTPS automatically within a few minutes.
3. Back in **Firebase → Authentication → Settings → Authorized domains**, add your new domain too, for example `gktechnique.com` and `www.gktechnique.com`.

## 7. First visit

1. Open your site and click **Sign in**. Sign in with your owner email.
2. Click your name in the top right. It should say **Program owner**. If it doesn't, check that the email in `config.js` and `firestore.rules` exactly matches the one you signed in with.
3. Go to **Design a session** and click **✓ Verify myself**, so your own coach sessions carry the badge.
4. Share the address with your coaches. They create their own accounts with **Sign in → Create an account** or Google. They can then design, upload and publish right away, and ask to be verified from the Design page. You approve requests from the same page.

---

## How the site works

| Who | Can |
|---|---|
| Anyone, no account needed | Browse every session, use the tactics board (boards save in their browser) |
| Signed-in coach | Design, upload (with AI drafting) and publish sessions; edit or delete their own; save drafts and tactics boards to their account; request verification |
| Program owner (you) | Everything above, plus approve or decline verification, delete or restore any session, and edit the diagrams on program sessions |

**Changing the built-in program sessions** means editing the files in the `data` folder, then uploading them again. With GitHub, edit the file there, and Netlify updates the site within a minute.

**If AI drafting says it isn't set up,** check the two environment variables in step 5, then redeploy.

**If sign-in fails with "unauthorized domain",** add the address you're visiting to Firebase's **Authorized domains** (step 5.5).
