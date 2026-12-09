# alpha-security

Answer Desk. Drafts answers to security questionnaires from a facts file. It refuses when a fact is missing, and a named person approves every answer before export.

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

Open http://127.0.0.1:3000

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
- A hosted copy needs a passcode on every draft request. With no passcode set it stays closed. Ten wrong tries lock the caller out for five minutes.

## Hosted copy

The app also runs on Vercel. It needs two variables set there, `ANTHROPIC_KEY` and `DEMO_PASSCODE`.
