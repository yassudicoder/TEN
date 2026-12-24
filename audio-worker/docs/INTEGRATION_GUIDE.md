# Website integration contract (prototype)

TEN's actual frontend source, backend/CMS and storage are not yet provided. This guide gives the proposed server-to-server contract.

Base URL: http://127.0.0.1:8768 (local testing). If TEN_API_TOKEN is configured, send X-TEN-Token on every request. Do not expose the service to the internet.

POST /api/v1/analyse or POST /api/v1/jobs with JSON:

```json
{
  "article_id":"ten-article-123",
  "title":"Strategic investment",
  "library":"brief",
  "language":"en",
  "locale_hint":"en-IN",
  "script":"The investment requires a careful assessment of demand and risk.",
  "production_mode":"auto",
  "revision":"1"
}
```

The CMS should provide the content in the listener's selected language. The locale hint should come from language preferences/locale policy, not a separate mandatory accent input. Allowed library values: brief, deep_dive, thinking, decisions, playbook, room. Repeat inputs are idempotent. Increase revision deliberately if an editor needs a rerender. Dialogue uses one explicitly labelled speaker per line, with two or more speakers; the same label gets the same assigned voice.

A job returns HTTP 202 with id, status, progress, error and result. Poll GET /api/v1/jobs/{id} until completed, failed or cancelled. GET /api/v1/jobs/{id}/audio returns the completed MP3. A result includes the actual render device and measured generation seconds, duration and real-time factor. All generated audio needs human review. Queued job cancellation is supported; running inference cannot be cancelled in this prototype.

After review, TEN's own backend should upload the approved MP3 to its existing storage and associate it with article revision, language/locale and voice IDs. The frontend's Play button should access approved cached audio. Storage upload, publisher, rights clearance, callback delivery and centralized multi-laptop queue are not implemented.

Production next steps: queue authentication, per-job authorization, request size/time/resource limits, review records, monitoring, retry policy, secure worker polling and upload, model revision and voice asset hashes, consent and data retention. Local API must not be treated as production-ready.

## Server-side Node reference client

`integrations/node/ten-client.mjs` is a minimal Node 20+ server-side helper; do not import it into client/browser code or set these secrets as `NEXT_PUBLIC_*` values. It is stack-neutral and is not yet integrated with TEN's actual backend. Set `TEN_WORKER_URL` (defaults to loopback) and `TEN_API_TOKEN` on the backend. It supports health, languages, voices, analyse, submit, status, result, queued cancellation and MP3 download. A non-2xx response throws `TenApiError` with `status` and the worker's JSON `detail` (kept out of the message, because validation details can echo submitted input); a failed or cancelled job in `waitForCompletion` throws with the job attached as `job`. Its polling timeout does not cancel a server-side job.

```js
import { createTenClient } from './integrations/node/ten-client.mjs';
const worker = createTenClient();
const job = await worker.submit({
  article_id: 'ten-article-123', revision: '1', title: 'Strategy',
  library: 'deep_dive', language: 'en-IN', production_mode: 'auto',
  script: 'The final approved article text in Indian English.'
});
// Save job.id in your CMS. Poll asynchronously in your backend worker, not
// in a short-lived HTTP request. Resume using this ID after a client timeout.
const completed = await worker.waitForCompletion(job.id);
const draftAudio = await worker.getAudio(completed.id);
// draftAudio is a Buffer. Store privately for editorial review; do NOT publish
// directly. The actual storage adapter and approval flow belong in the TEN CMS.
```

Map the frontend listener language option to a supported locale, request the translated script from the CMS, and return an approved object-storage/CDN URL from TEN's backend. This avoids requiring the MacBook to stay online for each listening session. If the selected locale has no approved recording yet, show unavailable/pending; do not silently serve a different accent. Pre-generation is the recommended initial publishing approach, not a live TTS stream. See DEVELOPER_HANDOFF.md for setup and unimplemented deployment gates.
