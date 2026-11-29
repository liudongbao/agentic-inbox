import assert from 'node:assert/strict';
import { unstable_startWorker } from './node_modules/wrangler/wrangler-dist/cli.js';
const config = new URL('./wrangler.multi-domain-smoke.json',import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:\/)/,'');
const worker = await unstable_startWorker({config,dev:{persist:false,port:4186}});
try {
 const response = await worker.fetch('http://localhost/accept');
 const result = await response.text();
 console.log(response.status,result);
 assert.equal(response.status,200);
} finally { await worker.dispose(); }
