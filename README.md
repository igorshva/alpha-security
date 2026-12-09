# alpha-security

Alpha Security. Drafts answers to security questionnaires from a facts file. It refuses when a fact is missing, and a named person approves every answer before export.

This is a drafting aid with a human in charge. It gives no security guarantees. All company data in this repo is made up.

## Run it

Needs Node 22 or newer.

```bash
npm install
```

```bash
cp .env.example .env
```

Add your Claude API key to `.env`, then start the server.

```bash
npm start
```

Open http://127.0.0.1:3000 for the landing page, or http://127.0.0.1:3000/demo for the app.

## Check it

```bash
npm test
```

```bash
npm run check
```

## Security basics

- The API key lives in `.env`, which git ignores. It never reaches the browser.
- The server listens on 127.0.0.1 only and rejects writes from other websites.
- Model output is untrusted. Code rejects any answer that cites a fact that does not exist, and code writes the refusal text.
- Questions are capped at 500 characters and passed to the model as data.
- Setting `DEMO_PASSCODE` turns on a passcode gate for every draft request. Ten wrong tries lock the caller out for five minutes.
- Export is locked on the server. The server signs each checked answer and each approval, and export accepts signed approvals only. Editing an answer or an approver name breaks the signature.
- Every approval is written to the server log with the name, time and answer text. On a laptop it is also appended to `approval-log.jsonl`.
- Model calls are capped at 60 per caller and 300 in total every ten minutes.

## Hosted copy

The app also runs on Vercel and needs `ANTHROPIC_KEY` set there. For the demo, `DEMO_PASSCODE` is left unset, so anyone with the link can ask questions. Set it and redeploy to close the app again.
