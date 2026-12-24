// Local-only handoff example, run after starting the worker. No publishing.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createTenClient } from './ten-client.mjs';
const payload=JSON.parse(await readFile(process.argv[2]||'examples/roundtable.json','utf8'));
const client=createTenClient();
const job=await client.submit(payload);
console.log('Job',job.id);
const complete=await client.waitForCompletion(job.id,{onProgress:j=>console.log(j.status,j.progress)});
const mp3=await client.getAudio(complete.id);
await mkdir('data/v2/downloads',{recursive:true});
const path=`data/v2/downloads/${complete.id}.mp3`;
await writeFile(path,mp3);
console.log('Saved for editorial review:',path);
console.log(JSON.stringify(complete.result,null,2));
