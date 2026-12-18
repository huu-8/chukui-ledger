// 한 번 열어 둔 뒤에는 인터넷이 끊기거나 느려도 화면이 다시 열리게 한다.
// 인터넷이 되면 새 화면을 받아 오고, 3초 안에 못 받으면 넣어 둔 화면을 바로 보여 준다.
const CACHE = 'chukui-ledger-v3';
const PAGE = 'index.html';

// 주소가 다른 곳으로 넘겨진(redirect) 응답은 화면 이동 요청에 그대로 못 쓰므로 새 응답으로 다시 싼다.
async function plain(res) {
  if (!res.redirected) return res;
  const body = await res.blob();
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    fetch(PAGE, { cache: 'reload' })
      .then(plain)
      .then((res) => (res.ok ? caches.open(CACHE).then((c) => c.put(PAGE, res)) : null))
      .catch(() => null)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const isPage = req.mode === 'navigate';

  const cached = () =>
    caches.open(CACHE).then((c) =>
      c.match(req, { ignoreSearch: true }).then((r) => r || (isPage ? c.match(PAGE) : undefined))
    );

  // 화면은 브라우저가 따로 넣어 둔 옛 판을 쓰지 않고, 열 때마다 서버에 새 판이 있는지 확인한다.
  const fromNet = (isPage ? fetch(req.url, { cache: 'no-cache' }) : fetch(req)).then(async (res) => {
    if (isPage) res = await plain(res);
    if (res && res.ok) {
      const c = await caches.open(CACHE);
      await c.put(isPage ? PAGE : req, res.clone());
    }
    return res;
  });
  e.waitUntil(fromNet.catch(() => null));

  const slow = new Promise((resolve) => setTimeout(resolve, 3000, 'slow'));
  e.respondWith(
    Promise.race([fromNet.catch(() => 'failed'), slow]).then(async (first) => {
      if (first instanceof Response && (first.ok || !isPage)) return first;
      const hit = await cached();
      if (hit) return hit;
      if (first instanceof Response) return first;
      return fromNet.catch(() => Response.error());
    })
  );
});
