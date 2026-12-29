// After deploying: is the page there, is the APK there, does the live connection open?
const site = process.argv[2];
async function once() {
  const page = await fetch(site + '/', { cache: 'no-store' });
  if (!page.ok || !(await page.text()).includes('manage.js')) throw new Error('page ' + page.status);
  const apk = await fetch(site + '/Kothajal.apk', { method: 'HEAD' });
  if (!apk.ok) throw new Error('apk ' + apk.status);
  await new Promise((done, fail) => {
    const ws = new WebSocket(site.replace(/^http/, 'ws') + '/ws');
    const timer = setTimeout(() => fail(new Error('websocket timeout')), 10000);
    ws.onopen = () => { clearTimeout(timer); ws.close(); done(); };
    ws.onerror = () => { clearTimeout(timer); fail(new Error('websocket refused')); };
  });
}
for (let attempt = 1; ; attempt++) {
  try { await once(); console.log('OK', site); process.exit(0); } catch (e) {
    console.log('try', attempt, String(e.message || e));
    if (attempt >= 24) process.exit(1);
    await new Promise(done => setTimeout(done, 10000));
  }
}
