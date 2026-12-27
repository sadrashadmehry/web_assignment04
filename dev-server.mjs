import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Stateless mock responses follow the examples in doc/http-monitor.yaml.
const exampleURL = { id: 1, url: 'https://example.com', interval_seconds: 30, failure_threshold: 3, status: 'down', last_checked_at: '2026-12-05T12:02:30Z', last_status_code: 503, consecutive_failures: 4, created_at: '2026-12-05T11:00:00Z' };
const errors = {400:['invalid_request','Invalid request'],401:['unauthorized','Authentication required or invalid credentials'],404:['not_found','URL not found'],415:['unsupported_media_type','Expected application/json']};
export function mockHandler(req, res) {
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods','GET, POST, PATCH, OPTIONS');
  const send = (status, data) => { res.writeHead(status, {'Content-Type':'application/json'}); res.end(JSON.stringify(data)); };
  const fail = status => { if(status === 401) res.setHeader('WWW-Authenticate','Bearer'); const [code,message] = errors[status]; send(status,{code,message}); };
  if(req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const path = new URL(req.url,'http://localhost');
  if(!['/users','/login'].includes(path.pathname) && !/^Bearer \S+$/i.test(req.headers.authorization || '')) return fail(401);
  let raw = '';
  req.on('data', chunk => { raw += chunk; if(raw.length > 16384) req.destroy(); });
  req.on('end', () => {
    let body;
    if(['POST','PATCH'].includes(req.method)) {
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return fail(415);
      try { body = JSON.parse(raw); } catch { return fail(400); }
      if(!body || typeof body !== 'object' || Array.isArray(body)) return fail(400);
    }
    if(req.method === 'POST' && ['/users','/login'].includes(path.pathname)) {
      if(Object.keys(body).some(k => !['username','password'].includes(k)) || !/^[a-zA-Z0-9_]{3,32}$/.test(body.username || '') || typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 64) return fail(400);
      return path.pathname === '/users' ? send(201,{id:1,username:body.username}) : send(200,{access_token:'mock-token-not-a-real-jwt',token_type:'Bearer',expires_in:3600});
    }
    if(path.pathname === '/urls' && req.method === 'GET') return send(200,[exampleURL]);
    const match = path.pathname.match(/^\/urls\/([1-9]\d*)(?:\/(statistics|alerts))?$/);
    if(path.pathname === '/urls' && req.method === 'POST' || match && !match[2] && req.method === 'PATCH') {
      const create = req.method === 'POST';
      const keys = create ? ['url','interval_seconds','failure_threshold'] : ['interval_seconds','failure_threshold'];
      if(!Object.keys(body).length || Object.keys(body).some(k => !keys.includes(k))) return fail(400);
      for(const [key,min,max] of [['interval_seconds',30,300],['failure_threshold',0,100]]) {
        if((create || key in body) && (!Number.isInteger(body[key]) || body[key] < min || body[key] > max)) return fail(400);
      }
      if(create) {
        try { if(typeof body.url !== 'string' || body.url.length > 2048 || !/^https?:\/\//.test(body.url) || !new URL(body.url).hostname) return fail(400); } catch { return fail(400); }
        return send(201,{...exampleURL,...body,id:2,status:'pending',last_checked_at:null,last_status_code:null,consecutive_failures:0});
      }
      return send(200,{...exampleURL,...body,id:Number(match[1])});
    }
    if(match && match[2] === 'statistics' && req.method === 'GET') {
      const date = path.searchParams.get('date');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) return fail(400);
      return send(200,{url_id:Number(match[1]),date,total_checks:100,successful_checks:96,failed_checks:4});
    }
    if(match && match[2] === 'alerts' && req.method === 'GET') return send(200,[{id:1,url_id:Number(match[1]),failure_count:4,failure_threshold:3,created_at:'2026-12-05T12:02:30Z'}]);
    fail(404);
  });
}
export function staticHandler(req,res) {
  const path = new URL(req.url,'http://localhost').pathname;
  const files = {'/':['index.html','text/html'], '/app.js':['app.js','text/javascript'], '/style.css':['style.css','text/css']};
  files['/fonts/niloofar-regular.ttf'] = ['fonts/niloofar-regular.ttf','font/ttf'];
  files['/fonts/niloofar-bold.ttf'] = ['fonts/niloofar-bold.ttf','font/ttf'];
  if(!files[path]) { res.writeHead(404); return res.end('Not found'); }
  const [file,type] = files[path];
  readFile(new URL(file,import.meta.url)).then(data => {res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});res.end(data);}).catch(() => {res.writeHead(500);res.end('Unable to read file');});
}
if(process.argv[1] === fileURLToPath(import.meta.url)) {
  http.createServer(mockHandler).listen(4010,'127.0.0.1',() => console.log('Mock API: http://localhost:4010 (stateless examples)'));
  http.createServer(staticHandler).listen(8000,'127.0.0.1',() => console.log('Dashboard: http://localhost:8000'));
}
