import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createTenClient,TenApiError} from './ten-client.mjs';

const id='1234567890abcdef1234567890abcdef';

test('server-to-server job, progress, completed audio, and token',async(t)=>{
  let polls=0;
  const server=http.createServer((req,res)=>{
    assert.equal(req.headers['x-ten-token'],'local-test');
    const send=(obj,code=200)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(obj));};
    if(req.url==='/api/v1/jobs' && req.method==='POST'){
      let body='';req.on('data',d=>body+=d);req.on('end',()=>{assert.equal(JSON.parse(body).language,'en-IN');send({id,status:'queued',progress:0},202);});return;
    }
    if(req.url===`/api/v1/jobs/${id}`){polls++;return send({id,status:polls===1?'running':'completed',progress:polls===1?20:100});}
    if(req.url===`/api/v1/jobs/${id}/audio`){res.writeHead(200,{'content-type':'audio/mpeg'});res.end(Buffer.from([1,2,3]));return;}
    send({error:'not found'},404);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const client=createTenClient({baseUrl:`http://127.0.0.1:${server.address().port}`,token:'local-test'});
  const job=await client.submit({language:'en-IN'});
  const completed=await client.waitForCompletion(job.id,{pollMs:1,timeoutMs:1000});
  assert.equal(completed.status,'completed');
  assert.deepEqual(await client.getAudio(id),Buffer.from([1,2,3]));
  await assert.rejects(client.getHealth(),/HTTP 404/);
});

test('languages, voices, and error status/detail',async(t)=>{
  const server=http.createServer((req,res)=>{
    const send=(obj,code=200)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(obj));};
    if(req.url==='/api/v1/languages')return send({candidate_locales:['en-IN','hi-IN'],production_approved:[]});
    if(req.url==='/api/v1/voices')return send({voices:[{id:'en-in-anchor',locale:'en-IN'}]});
    if(req.url==='/api/v1/analyse')return send({detail:'3 speakers but only 2 eligible voice profiles'},422);
    if(req.url===`/api/v1/jobs/${id}`)return send({id,status:'failed',progress:5,error:'RuntimeError: audio generation failed'});
    res.writeHead(500,{'content-type':'text/plain'});res.end('boom');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const client=createTenClient({baseUrl:`http://127.0.0.1:${server.address().port}`});
  assert.deepEqual((await client.getLanguages()).candidate_locales,['en-IN','hi-IN']);
  assert.equal((await client.getVoices()).voices[0].id,'en-in-anchor');
  await assert.rejects(client.analyse({}),e=>e instanceof TenApiError&&e.status===422&&e.detail==='3 speakers but only 2 eligible voice profiles'&&/HTTP 422/.test(e.message));
  await assert.rejects(client.getHealth(),e=>e.status===500&&e.detail===undefined);
  await assert.rejects(client.waitForCompletion(id,{pollMs:1,timeoutMs:1000}),e=>e.job?.status==='failed'&&/failed/.test(e.message));
});

test('invalid ID or insecure remote origin rejected',()=>{
  assert.throws(()=>createTenClient({baseUrl:'http://192.0.2.1:8768'}),/loopback/);
  assert.throws(()=>createTenClient({baseUrl:'https://worker.example',token:''}),/authentication/);
  assert.throws(()=>createTenClient({baseUrl:'http://127.0.0.1:8768/foo'}),/origin only/);
  assert.throws(()=>createTenClient().getAudio('../other'),/Invalid TEN job id/);
});
