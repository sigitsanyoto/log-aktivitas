/* Log Aktivitas: supaya aplikasi bisa dibuka tanpa internet.
   Unggah ke folder yang sama dengan index.html, dengan nama offline.js. Tidak perlu diubah saat index.html atau PDF diperbarui.

   - index.html: selalu diambil yang terbaru. Salinan di HP hanya dipakai bila internet tidak ada atau tidak menjawab.
   - Huruf (Google Fonts): disimpan sekali, lalu dipakai dari HP.
   - Pengingat Deadline: menampilkan notifikasi yang dikirim fungsi "ingatkan" di Supabase. Diketuk = Rencana terbuka.
   - PDF bacaan disimpan oleh index.html sendiri. Permintaan lain, termasuk ke Supabase, tidak disentuh. */
const RUANG = 'log-aktivitas-aplikasi';
const FOLDER = new URL('./', self.location.href).href;
const HALAMAN = [FOLDER, FOLDER + 'index.html'];
const BATAS_TUNGGU = 8000;   // milidetik

const ambilHalaman = () => fetch(FOLDER, { cache: 'no-cache', credentials: 'same-origin', redirect: 'manual' });
async function simpanHalaman(jawaban) {
  if (jawaban.ok) await (await caches.open(RUANG)).put(FOLDER, jawaban);
}

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(ambilHalaman().then(simpanHalaman));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

async function halaman(e) {
  const jaringan = ambilHalaman().then(j => {
    if (j.ok) e.waitUntil(simpanHalaman(j.clone()).catch(() => {}));   // memori penuh: halaman tetap tampil
    return j;
  });
  e.waitUntil(jaringan.catch(() => {}));   // jawaban yang datang terlambat tetap disimpan untuk berikutnya
  const salinan = await (await caches.open(RUANG)).match(FOLDER);
  if (!salinan) return jaringan;
  let pewaktu;
  const terlambat = new Promise(ok => { pewaktu = setTimeout(ok, BATAS_TUNGGU, salinan); });
  try {
    const j = await Promise.race([jaringan, terlambat]);
    return j.ok || j.type === 'opaqueredirect' ? j : salinan;
  } catch (x) { return salinan; }
  finally { clearTimeout(pewaktu); }
}
async function huruf(permintaan) {
  const ruang = await caches.open(RUANG), ada = await ruang.match(permintaan.url);
  if (ada) return ada;
  try {
    const j = await fetch(permintaan.url, { mode: 'cors', credentials: 'omit' });
    if (j.ok) { await ruang.put(permintaan.url, j.clone()).catch(() => {}); return j; }
  } catch (x) { /* dicoba dengan cara biasa di bawah */ }
  return fetch(permintaan);
}

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const alamat = new URL(r.url);
  if (r.mode === 'navigate' && HALAMAN.includes(alamat.origin + alamat.pathname)) e.respondWith(halaman(e));
  else if (['fonts.googleapis.com', 'fonts.gstatic.com'].includes(alamat.hostname)) e.respondWith(huruf(r));
});

/* Pengingat. iPhone mewajibkan setiap kiriman menampilkan notifikasi, jadi yang isinya tidak terbaca pun tetap ditampilkan.
   angka = jumlah tugas yang deadlinenya hari ini atau sudah lewat, tampil di ikon aplikasi, kecuali dimatikan di Profil > Notifikasi. */
self.addEventListener('push', e => {
  let x = {};
  try { x = e.data.json() || {}; } catch (err) { /* pakai kalimat umum di bawah */ }
  const kerja = [self.registration.showNotification(x.judul || 'Ada deadline', { body: x.isi || 'Buka Rencana untuk melihatnya.', tag: x.tanda || 'deadline', icon: FOLDER + 'ikon.png', lang: 'id', data: x.ke ? { ke: x.ke } : x.dl ? { dl: x.dl, lid: x.lid || '' } : null })];
  if (Number.isInteger(x.angka) && self.navigator.setAppBadge) kerja.push(caches.match(FOLDER + 'angka-mati').catch(() => null).then(mati => x.angka > 0 && !mati ? self.navigator.setAppBadge(x.angka) : self.navigator.clearAppBadge()).catch(() => {}));
  e.waitUntil(Promise.all(kerja));
});
/* Diketuk: langsung terbuka tugasnya, atau timeline untuk ringkasan minggu depan (ke) */
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const d = e.notification.data;
  e.waitUntil((async () => {
    const terbuka = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find(c => c.url.startsWith(FOLDER));
    if (!terbuka) return self.clients.openWindow(FOLDER + '#/' + (d && d.ke ? d.ke : 'pengingat' + (d ? '/' + d.dl + '-' + d.lid : '')));
    terbuka.postMessage(Object.assign({ buka: 'rencana' }, d));
    return terbuka.focus();
  })());
});
