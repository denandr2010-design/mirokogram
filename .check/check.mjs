// Drives the installed application on an emulator and takes pictures
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';

const API = process.env.API;
const OUT = 'shots'; mkdirSync(OUT, { recursive: true });
const PKG = 'app.mirokogram';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...a) => { try { return execFileSync('adb', a, { maxBuffer: 1e9 }).toString().trim(); } catch (e) { return `ERR ${e.stderr || e}`.slice(0, 400); } };
const sh = (c) => adb('shell', c);
const log = (...a) => console.log('##', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
let n = 0;
const shot = (name) => writeFileSync(`${OUT}/${API}-${String(n++).padStart(2, '0')}-${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e9 }));

let ws; let seq = 0; const calls = new Map(); const errors = [];
async function connect() {
  ws?.close();
  for (let i = 0; i < 40; i++) {
    const pid = sh(`pidof ${PKG}`);
    if (/^\d+/.test(pid)) {
      adb('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid.split(' ')[0]}`);
      try {
        const pages = await (await fetch('http://localhost:9222/json')).json();
        const page = pages.find((p) => p.type === 'page' && p.url.includes('mirokogram'));
        if (page) {
          ws = new WebSocket(page.webSocketDebuggerUrl);
          await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
          ws.onmessage = (e) => {
            const m = JSON.parse(e.data);
            if (m.id) { calls.get(m.id)?.(m); calls.delete(m.id); }
            if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300));
          };
          send('Runtime.enable');
          return true;
        }
      } catch { /* not yet */ }
    }
    await wait(1000);
  }
  log('NO PAGE'); return false;
}
const send = (method, params) => new Promise((r) => { const id = ++seq; calls.set(id, r); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => { if (calls.delete(id)) r({ timeout: true }); }, 20000); });
const ev = async (expression) => { const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); return m.timeout ? 'TIMEOUT' : m.result?.exceptionDetails ? `EXC ${m.result.exceptionDetails.exception?.description}`.slice(0, 300) : m.result?.result?.value; };
const until = async (expression, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(expression) === true) return Date.now() - t; await wait(200); } return 'NEVER'; };
const scale = Number(sh('wm density').match(/(\d+)$/)[1]) / 160;
const tapCss = async (selector) => { const p = await ev(`(()=>{const e=${selector};if(!e)return null;const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`); if (!Array.isArray(p)) { log('NO ELEMENT', selector); return; } sh(`input tap ${Math.round(p[0] * scale)} ${Math.round(p[1] * scale)}`); };
const ui = (text) => { sh('uiautomator dump /sdcard/u.xml'); const x = sh('cat /sdcard/u.xml'); const m = x.match(new RegExp(`(?:text|content-desc)="[^"]*(?:${text})[^"]*"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`, 'i')); return m && m.slice(1).map(Number); };
const tapUi = (text) => { const b = ui(text); if (!b) { log('NO UI', text); return false; } sh(`input tap ${(b[0] + b[2]) >> 1} ${(b[1] + b[3]) >> 1}`); return true; };
const post = (message) => ev(`mgBridge.postMessage(${JSON.stringify(JSON.stringify(message))})`);
const info = () => ev(`(async()=>{const c=getComputedStyle(document.documentElement);return {ua:navigator.userAgent.match(/Chrome.*/)[0],hidden:document.hidden,size:[innerWidth,innerHeight],top:c.getPropertyValue('--native-area-top'),bottom:c.getPropertyValue('--native-area-bottom'),cls:document.documentElement.className,sw:navigator.serviceWorker?.controller?.scriptURL,app:mgApp}})()`);

// A site with updates
const files = JSON.parse(readFileSync('dist/files.json'));
let packageInfo = { versionCode: 100, versionName: '1.0.0', minSdk: 26, size: 0, sha256: '', urls: [], notes: '' };
const requests = [];
createServer((req, res) => {
  const name = decodeURIComponent(req.url.split('?')[0].slice(1)); requests.push(name);
  const body = name === 'files.json' ? JSON.stringify(files) : name === 'android.json' ? JSON.stringify(packageInfo)
    : name === 'new.apk' ? readFileSync('apk/app-next.apk') : name === 'version.txt' ? changed : existsSync(`dist/${name}`) ? readFileSync(`dist/${name}`) : undefined;
  if (!body) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Length': Buffer.byteLength(body) }); res.end(body);
}).listen(8000);
const changed = 'updated over the air';

log('android', API, sh('getprop ro.build.version.release'), 'webview', sh('dumpsys webviewupdate | grep -i "Current WebView"'));
sh('settings put global window_animation_scale 1'); sh('settings put system screen_off_timeout 1800000'); sh('locksettings set-disabled true'); sh('svc power stayon true'); sh('settings put global hide_error_dialogs 1');
// The pretended account must stay as it is, so the servers are out of reach
log('root', adb('root')); await wait(4000); adb('wait-for-device');
for (const net of ['149.154.160.0/20', '91.108.0.0/16', '95.161.64.0/20', '185.76.151.0/24']) sh(`iptables -I OUTPUT -d ${net} -j DROP`);
for (const net of ['2001:b28:f23d::/48', '2001:b28:f23f::/48', '2001:67c:4e8::/48', '2001:b28:f23c::/48']) sh(`ip6tables -I OUTPUT -d ${net} -j DROP`);
log('blocked', sh('iptables -L OUTPUT -n | grep -c DROP'));
log('install', adb('install', '-r', 'apk/app-debug.apk'));
adb('logcat', '-c');
log('start', sh(`am start -W -n ${PKG}/.MainActivity | grep -E "TotalTime|Status"`));
await wait(1500); shot('start');
if (!await connect()) { await wait(3000); shot('nopage'); log(sh(`logcat -d | grep -E "mirokogram|AndroidRuntime|Page|WebHost" | tail -40`)); process.exit(0); }
log('login screen', await until(`!!document.querySelector('#auth-phone-number-form, #auth-qr-form, .Auth')`)); await wait(4000); shot('login'); log(await info());
log('errors at login', errors.splice(0));

const state = JSON.parse(readFileSync('state.json'));
await send('Page.enable');
const script = await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{if(location.origin==='null'||localStorage.account1)return;const s=${JSON.stringify(state)};for(const k in s)localStorage.setItem(k,s[k])})()` });
await ev(`localStorage.clear();location.reload();true`); await wait(3000);
log('chats first time', await until(`!!document.querySelector('.Chat')`)); await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script.result?.identifier });
// The browser writes the storage to the disk with a delay
await wait(12000);
sh(`am force-stop ${PKG}`); await wait(1000);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
log('cold start', sh(`am start -W -n ${PKG}/.MainActivity | grep TotalTime`)); await connect();
log('chats after', await until(`!!document.querySelector('.Chat')`)); await wait(4000); shot('chats'); log(await info()); log('errors', errors.splice(0));
log('timing', await ev(`(()=>{const n=performance.getEntriesByType('navigation')[0];return {dcl:Math.round(n.domContentLoadedEventEnd),load:Math.round(n.loadEventEnd),paint:performance.getEntriesByType('paint').map(p=>Math.round(p.startTime))}})()`));
log('fps', await ev(`new Promise(r=>{let c=0;const t=performance.now();const f=()=>{c++;performance.now()-t<1000?requestAnimationFrame(f):r(c)};f()})`));
log('service', sh(`dumpsys activity services ${PKG} | grep -E "isForeground|ServiceRecord|types=" | head`));

await tapCss(`[...document.querySelectorAll('.Chat')].find(e=>/Боб/.test(e.innerText))`); await wait(2500); shot('chat');
await tapCss(`document.querySelector('#editable-message-text')`); await wait(3000); shot('keyboard');
log('keyboard', await ev(`(()=>{const r=e=>{const b=document.querySelector(e)?.getBoundingClientRect();return b&&[Math.round(b.top),Math.round(b.bottom)]};return {size:innerHeight,comp:r('.middle-column-footer .composer-wrapper'),kb:document.body.classList.contains('keyboard-visible'),h:getComputedStyle(document.documentElement).getPropertyValue('--ios-keyboard-height')}})()`));
sh('input text hello'); await wait(800); shot('typed');
sh('input keyevent 4'); { const t = Date.now(); while (Date.now() - t < 8000 && await ev(`document.body.classList.contains('keyboard-visible')`)) await wait(100); log('keyboard left after', Date.now() - t); } await wait(700); log('keyboard gone', await ev(`[document.body.classList.contains('keyboard-visible'),!!document.querySelector('#MiddleColumn .Composer')]`)); shot('kbclosed');
sh('input keyevent 4'); await wait(2000); shot('back'); log('list after back', await ev(`document.querySelector('#Main').className.includes('left-column-open')`));

// Files
log('file', await ev(`new Promise(async(r)=>{const old=mgBridge.onmessage;const w=(t)=>new Promise(x=>{mgBridge.onmessage=(e)=>{const m=JSON.parse(e.data);if(m.t===t)x(m.value);else old(e)}});let p=w('fileNext');mgBridge.postMessage(JSON.stringify({t:'file',name:'check.png',type:'image/png'}));let a=await p;p=w('fileNext');const b=new Uint8Array(await (await fetch('./icon-192x192.png')).arrayBuffer());mgApp.canSendBuffers?mgBridge.postMessage(b.buffer):mgBridge.postMessage(JSON.stringify({t:'fileText',data:btoa(String.fromCharCode(...b))}));let c=await p;p=w('fileDone');mgBridge.postMessage(JSON.stringify({t:'fileEnd'}));r([a,c,await p]);mgBridge.onmessage=old})`), sh('ls -la /sdcard/Pictures/Mirokogram'));
log('emoji', await ev(`fetch('./img-apple-64/1f600.avif').then(r=>r.status)`), await ev(`fetch('./nothing.js').then(r=>r.status)`), 'range', await ev(`fetch('./notification.mp3').then(async r=>[r.status,(await r.blob()).size])`));

// In the background
sh('input keyevent 3'); await wait(1500);
log('background', await ev(`[document.hidden, mgApp.isForeground]`));
const avatar = await ev(`fetch('./icon-192x192.png').then(r=>r.blob()).then(b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b)}))`);
await post({ t: 'message', chatId: '42', messageId: 105, kind: 'private', title: 'Боб', text: 'Ты где?', time: Date.now(), canReply: true, icon: avatar });
await post({ t: 'message', chatId: '42', messageId: 106, kind: 'private', title: 'Боб', text: 'Мы уже выходим', time: Date.now(), canReply: true, icon: avatar });
await wait(800); shot('headsup');
await post({ t: 'message', chatId: '-1000000000555', messageId: 502, kind: 'group', title: 'Поездка на море', sender: 'Коля', senderId: '43', text: 'Билеты взял', time: Date.now(), canReply: true });
await wait(5000); sh('cmd statusbar expand-notifications'); await wait(1500); shot('notifications');
log('reply button', tapUi('Ответить|Reply')); await wait(1500); sh('input text ok'); await wait(500); shot('reply'); sh('input keyevent 66'); await wait(1500); shot('replied'); sh('cmd statusbar collapse'); sh('input keyevent 4');

// Media
log('audio', await ev(`(async()=>{const a=window.__a=new Audio('./call_ringing.mp3');a.loop=true;await a.play();navigator.mediaSession.metadata=new MediaMetadata({title:'Группа крови',artist:'Кино',artwork:[{src:'./icon-512x512.png'}]});navigator.mediaSession.setActionHandler('pause',()=>{a.pause();navigator.mediaSession.playbackState='paused';window.__paused=1});navigator.mediaSession.setActionHandler('play',()=>a.play());navigator.mediaSession.setActionHandler('nexttrack',()=>{window.__next=1});navigator.mediaSession.setActionHandler('previoustrack',()=>{});navigator.mediaSession.setActionHandler('seekto',()=>{});navigator.mediaSession.playbackState='playing';navigator.mediaSession.setPositionState({duration:285,position:40,playbackRate:1});return !a.paused})()`));
await wait(1500); sh('cmd statusbar expand-notifications'); await wait(1500); shot('media'); log('service', sh(`dumpsys activity services ${PKG} | grep -E "isForeground|types=" | head -3`)); log('sessions', sh(`dumpsys media_session | grep -A12 "${PKG}" | grep -E "state=|description" | head -4`));
sh('input keyevent 87'); sh('input keyevent 127'); await wait(1000); log('keys', await ev(`[window.__next,window.__paused,__a.paused]`)); sh('cmd statusbar collapse');
await ev(`navigator.mediaSession.metadata=null`); await wait(800); log('service after', sh(`dumpsys activity services ${PKG} | grep -E "isForeground|types=" | head -3`));

// The task is thrown away, the page has to stay
await ev('window.__mark=1');
const task = sh(`dumpsys activity activities | grep -oE "Task\\{[^}]*${PKG}[^}]*" | grep -oE "#[0-9]+" | head -1`).replace('#', '');
log('remove task', task, sh(`am stack remove ${task}`).slice(0, 100)); await wait(2500);
log('alive', sh(`pidof ${PKG}`), await ev(`[window.__mark, document.hidden]`));
log('warm start', sh(`am start -W -n ${PKG}/.MainActivity | grep TotalTime`)); await wait(1500); shot('warm'); log('same page', await ev(`[window.__mark, document.hidden, mgApp.isForeground]`));

// From the notification into the chat
await ev(`(()=>{const T=Date.now();window.__ev=[];const w=(...a)=>__ev.push([Date.now()-T,...a]);addEventListener('popstate',(e)=>w('pop',JSON.stringify(e.state)),true);for(const n of ['go','back','pushState','replaceState']){const o=history[n];history[n]=function(...a){w(n,JSON.stringify(a[0]),new Error().stack.split('\\n').slice(2,5).map((l)=>l.trim().slice(0,90)).join(' < '));return o.apply(this,a)}}document.addEventListener('visibilitychange',()=>w('hidden',document.hidden));const old=mgBridge.onmessage;mgBridge.onmessage=(e)=>{w('native',String(e.data).slice(0,120));old(e)};new MutationObserver(()=>w('main',document.querySelector('#Main').className.includes('left-column-open'))).observe(document.querySelector('#Main'),{attributeFilter:['class']})})()`);
sh('input keyevent 3'); await wait(1000);
await post({ t: 'message', chatId: '44', messageId: 0, kind: 'private', title: 'Анна', text: 'Привет!', time: Date.now(), canReply: true }); await wait(6000);
sh('cmd statusbar expand-notifications'); await wait(1500); log('open from notification', tapUi('Привет!')); await wait(2500); shot('opened'); log('opened', await ev(`document.querySelector('.MiddleHeader .fullName')?.textContent`));
const PLACE = `({cls:document.querySelector('#Main').className,left:Math.round(document.querySelector('#LeftColumn').getBoundingClientRect().left),middle:Math.round(document.querySelector('#MiddleColumn').getBoundingClientRect().left),hidden:document.hidden,run:document.getAnimations().filter((a)=>a.playState!=='finished').length,hist:history.length,body:document.body.className})`;
log('place', await ev(PLACE)); await wait(3000); shot('opened2'); log('place later', await ev(PLACE)); log('events so far', await ev('__ev'));
sh('input keyevent 4'); await wait(1200);

// Incoming call
sh('input keyevent 3'); await wait(800); await post({ t: 'call', name: 'Анна', isVideo: true }); await wait(2500); shot('call'); await post({ t: 'callEnd' });

// Looks of the system
sh(`am start -n ${PKG}/.MainActivity`); await wait(1200);
sh('cmd uimode night yes'); await wait(2500); shot('night'); log('events', await ev('__ev')); log('night', await ev(`[matchMedia('(prefers-color-scheme: dark)').matches, document.documentElement.className]`));
sh('cmd uimode night no'); await wait(2000); log('day', await ev(`[matchMedia('(prefers-color-scheme: dark)').matches, document.documentElement.className]`)); shot('day');
sh('cmd overlay enable com.android.internal.systemui.navbar.threebutton'); log('buttons came', await until(`document.documentElement.classList.contains('mg-buttonNavigation')`, 15000)); await wait(1000); shot('buttons'); log('buttons', await ev(`[getComputedStyle(document.documentElement).getPropertyValue('--native-area-bottom'),document.documentElement.className]`));
sh('cmd overlay enable com.android.internal.systemui.navbar.gestural'); await wait(2500);
sh('settings put system accelerometer_rotation 0; settings put system user_rotation 1'); await wait(3000); shot('landscape'); log('landscape', await ev(`[innerWidth,innerHeight,getComputedStyle(document.documentElement).getPropertyValue('--native-area-left')]`));
sh('settings put system user_rotation 0'); await wait(2500);
log('errors', errors.splice(0));

// Settings of the application
await ev(`document.querySelector('.ios-tab-bar [aria-label="Настройки"]')?.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:0}))`); await wait(1500);
await ev(`[...document.querySelectorAll('#LeftColumn *')].filter(e=>e.childElementCount===0&&e.textContent==='Настройки Mirokogram').at(-1)?.click()`); await wait(1500);
await ev(`[...document.querySelectorAll('#LeftColumn *')].filter(e=>e.childElementCount===0&&e.textContent==='Приложение для Android').at(-1)?.click()`); await wait(1500); shot('settings');

// Files that have changed
files.build = 'next'; files.time = Date.now() + 1e6; files.files['version.txt'] = [createHash('sha256').update(changed).digest('hex'), Buffer.byteLength(changed)];
requests.length = 0;
await ev(`window.__u=[];(()=>{const o=mgBridge.onmessage;mgBridge.onmessage=(e)=>{const m=JSON.parse(e.data);if(m.t==='update')__u.push([m.status,m.kind,m.size]);o(e)}})()`);
await post({ t: 'checkUpdate' }); await wait(3500); log('web update', await ev('__u'), requests.slice()); shot('update');
await post({ t: 'applyUpdate' }); await wait(6000); await connect(); log('updated', await ev(`fetch('./version.txt').then(r=>r.text())`), await ev(`window.__mark`), sh(`run-as ${PKG} ls files/web files/web/blobs`));
await until(`!!document.querySelector('.Chat')`); await wait(2000); shot('afterupdate');

// New package
const apk = readFileSync('apk/app-next.apk');
packageInfo = { versionCode: 101, versionName: '1.1.0', minSdk: 26, size: apk.length, sha256: createHash('sha256').update(apk).digest('hex'), urls: ['http://10.0.2.2:8000/new.apk'], notes: 'Проверка обновления' };
await ev(`window.__u=[];(()=>{const o=mgBridge.onmessage;mgBridge.onmessage=(e)=>{const m=JSON.parse(e.data);if(m.t==='update')__u.push([m.status,m.kind,+m.progress.toFixed(2)]);o(e)}})()`);
await post({ t: 'checkUpdate' }); await wait(6000); log('package', await ev('__u')); shot('package');
await post({ t: 'applyUpdate' }); await wait(4000); shot('permission'); log('allow', sh(`appops set ${PKG} REQUEST_INSTALL_PACKAGES allow`)); sh('input keyevent 4'); await wait(5000); shot('installer');
log('confirm', tapUi('text="(Update|Install|Обновить|Установить)"') || tapUi('^(Update|Install)$')); await wait(9000); shot('installed'); log('version', sh(`dumpsys package ${PKG} | grep versionCode`), 'alive after update', sh(`pidof ${PKG}`));
log('installer says', sh(`logcat -d | grep -E "Updates|PackageInstaller" | tail -5`));

// Start of the phone: nobody sees the page
sh(`am force-stop ${PKG}`); await wait(1000); adb('root'); await wait(3000); adb('wait-for-device');
sh(`cmd deviceidle tempwhitelist -d 60000 ${PKG}`);
log('boot', sh(`am broadcast -a android.intent.action.BOOT_COMPLETED -n ${PKG}/.StartReceiver`)); await wait(8000);
if (/^\d/.test(sh(`pidof ${PKG}`)) && await connect()) { log('headless', await until(`!!document.querySelector('.Chat')`, 20000), await ev(`[document.hidden, mgApp.isForeground]`)); }
else log('not started by boot', sh(`logcat -d | grep -E "LinkService|StartReceiver" | tail -5`));
sh(`am start -n ${PKG}/.MainActivity`); await wait(3000); shot('afterboot');
log('memory', sh(`dumpsys meminfo ${PKG} | grep -E "TOTAL PSS|TOTAL:" | head -2`));
writeFileSync(`shots/${API}-logcat.txt`, sh('logcat -d'));
log('crashes', sh(`logcat -d | grep -E "FATAL|AndroidRuntime: |WebHost|LinkService:" | tail -30`));
log('page log', sh(`logcat -d -s Page | grep -iE "error|refused|fail|denied" | grep -v "ENCRYPTED\\|WebSocket" | sort | uniq -c | sort -rn | head -12`));
process.exit(0);
