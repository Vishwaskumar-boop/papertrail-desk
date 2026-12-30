# Submission guide

## 1. Review and run locally

Install Node 24.14+ and open the project folder in VS Code. Run:

```
npm ci
npm test
npm start
```

The initial dataset has 12 orders: 4 late, 4 at risk, 3 on track and 1 delivered. The queue includes 10 of the 11 open orders. Start a fresh demo database before recording.

## 2. Suggested video walkthrough (3–5 minutes)

Use your own voice and screen recording; don't imply you personally authored generated code.

| Time | Show |
|---|---|
| 0:00–0:30 | Explain that PaperTrail helps the operations lead find late orders and customers check status. |
| 0:30–1:05 | Show the dashboard; select Late, then Stage → On hold. Open PT-1009 and explain the missing imported hold reason. Clear filters. |
| 1:05–1:50 | Open PT-1002. Enter your name, place on hold with a reason, then resume and advance. Show history and timestamps. |
| 1:50–2:25 | Open customer tracking. Search PT-1002 with daniel.okoro@example.com. Show friendly status and no staff notes. Try a wrong email. |
| 2:25–3:05 | Show the priority queue and explain the additive scoring and what it could get wrong. |
| 3:05–4:00 | Open the code you genuinely understand best (suggested: `server/rules.ts` or `server/db.ts`). Explain a boundary case and run the tests. |
| 4:00–4:30 | Explain what you learned yourself, what AI did, and production limitations. |

Do not submit a video until you have actually tested the app and can explain the code.

## 3. Own the implementation before submitting

Suggested small exercises:
* Change a score weight in `server/rules.ts`; explain how that affects two specific orders. Update a test if the expected ranking changes.
* Change the comparison date to Friday and confirm the "at risk" boundary skips the weekend.
* Send a request to advance a held order directly. Explain why the HTTP API refuses it.
* Explain why a single SQLite transaction protects against an order changing without its audit record.

Complete the personal reflection in README with honest details, then commit your change. The project includes AI-assisted development commits under an AI-assistance identity; they are not fabricated personal commits.

## 4. Push your own GitHub repository

Create a new empty repository on GitHub, then run from the project directory:

```sh
git status
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPO.git
git branch -M main
git push -u origin main
```

If the .git folder was not extracted, initialize a repository and create an initial commit first.
Do not include node_modules, local SQLite database files or credentials.
Paste the repository URL and your 3–5 minute video link into the Globeia submission form.

## 5. Technical interview drill

- Why does PT-1006, received Saturday 2 January, have a due date of 15 January?
- Why is an order due today at risk rather than late?
- Why does a hold keep the target clock running?
- How does the backend compute the next stage? What happens if someone sends a destination?
- How does the revision check detect stale edits?
- What does the SQLite transaction guarantee?
- Why is the tracking API response different from the staff response?
- Why keep PT-1007 and PT-1008 instead of deduplicating them automatically?
- What is the score formula and when might it make a poor recommendation?
- What would you change before exposing the system publicly?
