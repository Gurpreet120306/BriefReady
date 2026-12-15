# BriefReady

BriefReady turns a client request into an editable project brief. A client and developer can review what was requested, what is still unclear and what needs approval before work begins.

## Live demo

[Open BriefReady](https://briefready-web-lovat.vercel.app/)

**Try a short request.** Ask for a modern website with a quick turnaround. Compare the source wording with the checklist, answer a clarification and inspect the open issues in a draft export. The hosted build may differ from this checkout.

## Problem statement

A phrase like “launch quickly” expresses urgency without establishing a date. A suggested feature can become an accidental commitment when a conversation is converted into a specification. Teams need a way to preserve the source, clarify gaps and review changes together.

## Target users

- **Clients and founders** can explain the intended outcome and review decisions in everyday language.
- **Freelancers and agencies** can separate agreed deliverables from possible additions before estimating work.
- **Developers and reviewers** can inspect evidence, acceptance scenarios and unresolved technical choices.

## Our solution

The workspace keeps the original request alongside an editable draft, evidence-backed requirements, ambiguous phrases, decisions and a delivery board. The client brief and engineering specification draw on the same project and submitted answers.

## Key features

- Email sign-in and optional Google sign-in, project lists, account profiles and recent projects.
- Guided intake with three experience levels and a seven-question limit.
- Separate scope and delivery states, subtasks and optional AI suggestions.
- Copy a structured brief or a numbered list of unanswered questions.
- Preview a document before downloading. Signatures and approvals are left for people to complete.

## Major product improvements

**Adaptive clarification.** The intake level influences question wording. A client-side filter excludes implementation choices from nontechnical intake. Questions use the initial analysis and the recorded answers.

**Traceability and readiness.** Source quotes are checked against the supplied text. The readiness panel explains earned points, unresolved topics and unclear statements. The score is an uncapped review aid. It is neither a percentage nor a client approval.

**Document generation.** The client brief includes decision prompts, draft acknowledgement and explicit unknowns. The SRS connects functional IDs to source passages and proposed acceptance scenarios. Unverified origins remain pending.

## End-to-end workflow

1. Sign in and describe the project. Include relevant reference text only when appropriate.
2. Review the extracted scope, exclusions and language that needs clarification.
3. Submit answers, edit the brief and review optional recommendations.
4. Track delivery separately from scope approval. Inspect the readiness breakdown.
5. Copy remaining questions or generate a client brief and SRS. Check dates, monetary amounts, exclusions and source attribution before sharing.

## System architecture

```mermaid
flowchart LR
    U[Client or developer] --> UI[React workspace]
    UI -->|API requests| Proxy[Vite proxy or Vercel rewrite]
    Proxy --> API[FastAPI]
    API --> DB[(MongoDB)]
    API --> AI[Gemini API]
    AI --> V[Pydantic and evidence checks]
    V --> API
    API -->|Structured draft| UI
    UI --> E[Browser export renderers]
    E --> PDF[PDF]
    E --> DOC[Editable Word]
    E --> MD[Markdown]
    API -. Optional file storage .-> S3[Private S3 bucket]
```

## Technology stack

| Layer | Implementation |
| --- | --- |
| Browser | React, React Router, Vite, Bootstrap, Bootstrap Icons, Tailwind CSS and project CSS |
| API | Python, FastAPI, Pydantic, HTTPX and Uvicorn |
| Persistence | Async PyMongo, MongoDB and browser storage for selected local state |
| Identity | Cookie sessions, salted scrypt password hashes and optional Google OAuth via Authlib |
| Exports | pdfmake, docx and browser Blob downloads |
| Hosting configuration | Vercel frontend with an API rewrite to Render |

## AI integration

The shared HTTP client targets Google Gemini 3.1 Flash Lite. The client checks the configured provider and model before sending requests. The generic settings defaults do not satisfy this check. Use the model and provider supported by [the AI client](Backend/app/services/ai_client.py).

- Initial analysis requests JSON and validates it against the brief model. Invalid structure or quotation evidence can trigger a second attempt.
- A separate instruction pass converts submitted answers into standalone statements. Suggestions remain optional.
- Client and SRS routes check project ownership and version, request structured data and validate the returned fields. The SRS maps selected passage keys back to source text.
- A literal match establishes where a passage came from. A reviewer must still decide whether it supports the generated interpretation.

## Export capabilities

| Document | PDF | Word | Markdown |
| --- | --- | --- | --- |
| Client project brief | Yes | Yes | No |
| Software requirements specification | Yes | Yes | Yes |

The PDF uses styled tables and page numbering. Word contains editable paragraphs and lists. Markdown uses headings and text rows. Visual layout differs across formats.

## Local development setup

Use a current Node.js release supported by Vite, npm, Python 3.13, a development MongoDB database and Gemini access. Run commands from the repository root in separate PowerShell terminals.

**Backend**

```powershell
Set-Location Backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
# Configure Backend/.env before starting the service.
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

**Frontend**

```powershell
Set-Location Frontend
npm ci
# Set the development proxy target before starting Vite.
npm run dev
```

Open the address printed by Vite. Confirm that the API health route at `/api/v1/health` reaches your development service. Vite can otherwise proxy to the hosted backend.

## Environment configuration

Keep credentials out of source control. Use local environment files and the deployment provider’s settings.

| Location or purpose | Names |
| --- | --- |
| Backend database and AI | `MONGODB_URI`, `MONGODB_DB`, `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`, `AI_TIMEOUT` |
| Frontend origins and sessions | `FRONTEND_ORIGIN`, `DEV_FRONTEND_ORIGIN`, `AUTH_COOKIE_SECURE` |
| Optional Google sign-in | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `OAUTH_SESSION_SECRET` |
| Frontend development proxy or direct API | `BRIEFREADY_API_PROXY_TARGET`, `VITE_API_URL` |
| Optional backend file storage | `BRIEFREADY_PRIVATE_BUCKET`, `AWS_DEFAULT_REGION` |

Use a private bucket and backend AWS identity for the optional file endpoints. Only public browser configuration belongs in Vite variables.

## Testing and validation

Run the offline regression checks from the repository root.

```powershell
Set-Location Backend
.\.venv\Scripts\python.exe -m pytest -q test_scope_rules.py
Set-Location ../Frontend
node --test tests/evidence.test.mjs
npm run lint
npm run build
```

**Verified during preparation** — four Python tests and four JavaScript tests passed. The five changed browser modules passed ESLint. Vite compiled a production bundle in memory with the staged modules. The existing analysis and repository scripts ran with simulated AI and storage. Fixture-based checks generated client and SRS PDFs, editable Word files and SRS Markdown. They checked document structure, identifiers, long input and currency encoding.

**Manual verification still needed** — use a development database and provider account for live tests. The existing `test_engine.py` calls the AI service. The existing `test_repository.py` creates, updates and deletes a test record. Review normal and long exports visually. Test signed-in flows, keyboard navigation, profile sync and cross-device project updates. Check the hosted application after deployment.

## Privacy and responsible AI

Project text, selected reference text and relevant clarifications may be sent to the AI provider. Do not submit secrets or unnecessary personal information. MongoDB stores account, session and project records. The browser can retain local project state. Sign-out ends the active session and does not guarantee removal of cached content. Review generated proposals, data practices and external obligations before implementation.

## Accessibility

The interface includes form labels, named icon buttons, keyboard-operable controls and status messages for several actions. Keyboard-only, screen-reader and exported-document accessibility checks remain manual. No conformance certification is claimed.

## Known limitations

- AI may misinterpret negations, conflict resolution or evidence. Automatic date and currency recognition is conservative and language dependent.
- An edited summary may contain both human and generated text. An exact edit author is not always available.
- Cross-device updates require reloading or refocusing relevant views. Concurrent edits may require a refresh.
- Signed-in generation requires working database and provider access. A generated draft is not a contract or evidence that tests passed.

## Future roadmap

- Review source passages side by side with proposed requirements.
- Add explicit approval records and richer document revision comparisons.
- Expand multilingual regression cases and automated export layout checks.

## Team contributions

**Team to complete before submission.** Add each member’s name, role and verified contributions. Include links to relevant commits or demonstrations where appropriate.

## AI assistance and third-party disclosures

Google Gemini powers runtime generation. OpenAI Codex assisted with the submission update, including code, documentation and offline testing. The project uses the open-source libraries listed in [package.json](Frontend/package.json) and [requirements.txt](Backend/requirements.txt). Google OAuth and AWS S3 are optional integrations. The team should confirm other development tools, third-party assets, prior work and hackathon-specific disclosure requirements before submission.

