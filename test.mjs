import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mockHandler, staticHandler } from './dev-server.mjs';
test('mock contract: authentication, validation, URL settings, statistics and alerts', async () => {
  const server = http.createServer(mockHandler); await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (path,method='GET',body,authorized=true) => fetch(base+path,{method,headers:{'Content-Type':'application/json',...(authorized?{Authorization:'Bearer mock'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  try {
    assert.equal((await request('/urls','GET',null,false)).status,401);
    assert.equal((await request('/users','POST',{username:'ab',password:'12345678'},false)).status,400);
    assert.equal((await request('/users','POST',{username:'student',password:'12345678'},false)).status,201);
    assert.equal((await (await request('/login','POST',{username:'student',password:'12345678'},false)).json()).token_type,'Bearer');
    const urls = await (await request('/urls')).json(); assert.equal(urls[0].status,'down');
    const body = {url:'https://example.org',interval_seconds:30,failure_threshold:0};
    assert.equal((await (await request('/urls','POST',body)).json()).status,'pending');
    assert.equal((await request('/urls','POST',{...body,interval_seconds:29})).status,400);
    assert.equal((await request('/urls/1','PATCH',{url:'https://changed.example'})).status,400);
    assert.equal((await (await request('/urls/1','PATCH',{failure_threshold:0})).json()).failure_threshold,0);
    assert.equal((await request('/urls/1/statistics?date=2026-02-30')).status,400);
    const stats = await (await request('/urls/1/statistics?date=2026-12-05')).json();
    assert.equal(stats.total_checks,stats.successful_checks+stats.failed_checks);
    assert.equal((await (await request('/urls/1/alerts')).json())[0].failure_count,4);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
test('static server serves dashboard and rejects unknown paths', async () => {
  const server = http.createServer(staticHandler); await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.match(await (await fetch(base)).text(),/داشبورد پایش HTTP/);
    for (const weight of ['regular','bold']) {
      const font = await fetch(`${base}/fonts/niloofar-${weight}.ttf`);
      assert.equal(font.status,200);
      assert.match(font.headers.get('content-type'),/font\/ttf/);
      assert.ok((await font.arrayBuffer()).byteLength > 1000);
    }
    assert.equal((await fetch(base+'/doc/http-monitor.yaml')).status,404);
  }
  finally {server.closeAllConnections(); await new Promise(resolve => server.close(resolve));}
});
