// Server-side example for Node 20+. Do not import from a browser/client component.
import { setTimeout as delay } from 'node:timers/promises';

// Thrown for a non-2xx worker response. `status` is the HTTP status; `detail` is the worker's JSON
// "detail" when it sent one (a message string, or FastAPI validation entries). The detail is kept out
// of the message on purpose: validation entries can echo submitted input, so callers choose what to show.
export class TenApiError extends Error {
  constructor(message, {status, detail} = {}) {
    super(message);
    this.name = 'TenApiError';
    this.status = status;
    this.detail = detail;
  }
}

async function errorDetail(resp) {
  if (!(resp.headers.get('content-type') || '').toLowerCase().includes('application/json')) return undefined;
  try { return (await resp.json())?.detail; } catch { return undefined; }
}

export function createTenClient({
  baseUrl = process.env.TEN_WORKER_URL || 'http://127.0.0.1:8768',
  token = process.env.TEN_API_TOKEN || '',
  requestTimeoutMs = 30000,
} = {}) {
  const origin = new URL(baseUrl);
  if (origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/') {
    throw new Error('TEN_WORKER_URL must be an origin only');
  }
  const local = ['localhost','127.0.0.1','[::1]'].includes(origin.hostname);
  if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && local)) {
    throw new Error('Plain HTTP is allowed only on loopback');
  }
  if (!local && !token) throw new Error('A private remote worker requires authentication');
  if (!Number.isSafeInteger(requestTimeoutMs) || requestTimeoutMs < 1) throw new Error('Invalid request timeout');

  const jobId = id => {
    if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id)) throw new Error('Invalid TEN job id');
    return id;
  };
  async function request(path, {method='GET', body, binary=false, timeoutMs=requestTimeoutMs}={}) {
    const headers = {};
    if (token) headers['X-TEN-Token'] = token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const resp = await fetch(new URL(path, origin), {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs), redirect:'error', cache:'no-store',
    });
    if (!resp.ok) {
      throw new TenApiError(`TEN API ${method} ${path}: HTTP ${resp.status}`, {status: resp.status, detail: await errorDetail(resp)});
    }
    if (binary) {
      if (!(resp.headers.get('content-type') || '').toLowerCase().startsWith('audio/mpeg')) throw new Error('Unexpected audio type');
      return Buffer.from(await resp.arrayBuffer());
    }
    return resp.json();
  }
  const submit = payload => request('/api/v1/jobs', {method:'POST', body:payload});
  const analyse = payload => request('/api/v1/analyse', {method:'POST', body:payload});
  const getJob = (id, timeoutMs=requestTimeoutMs) => request(`/api/v1/jobs/${jobId(id)}`,{timeoutMs});
  const getAudio = id => request(`/api/v1/jobs/${jobId(id)}/audio`,{binary:true});
  const getResult = id => request(`/api/v1/jobs/${jobId(id)}/result`);
  const getHealth = () => request('/api/v1/health');
  const getLanguages = () => request('/api/v1/languages');
  const getVoices = () => request('/api/v1/voices');
  const cancelQueued = id => request(`/api/v1/jobs/${jobId(id)}/cancel`,{method:'POST'});
  async function waitForCompletion(id, {timeoutMs=1800000, pollMs=2000, onProgress=()=>{}}={}) {
    jobId(id);
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || !Number.isSafeInteger(pollMs) || pollMs < 1) throw new Error('Invalid polling settings');
    const deadline = Date.now()+timeoutMs;
    while (Date.now()<deadline) {
      const remaining = Math.max(1,deadline-Date.now());
      const j = await getJob(id,Math.min(requestTimeoutMs,remaining));
      onProgress(j);
      if (j.status==='completed') return j;
      if (j.status==='failed' || j.status==='cancelled') throw Object.assign(new Error(`TEN job ${j.status}; check local worker logs`), {job: j});
      if (!['queued','running'].includes(j.status)) throw new Error('Unknown TEN job status');
      await delay(Math.min(pollMs,Math.max(0,deadline-Date.now())));
    }
    throw new Error(`TEN poll timeout: ${id}; query the existing job before resubmitting`);
  }
  return {submit,analyse,getJob,getAudio,getResult,getHealth,getLanguages,getVoices,cancelQueued,waitForCompletion};
}
