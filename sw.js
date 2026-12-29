/* zinervideo — service worker.
   Fica em assets/ (única pasta servida além do index.html), então o escopo
   padrão dele cobre assets/. A página tenta registrar com escopo da raiz:
   se o servidor um dia mandar o cabeçalho Service-Worker-Allowed, ele passa
   a controlar a página inteira e o Chrome oferece a instalação completa.
   Sem isso, ele ainda guarda a casca do app em cache.
   Estratégia: navegação sempre pela rede primeiro (nunca serve versão
   velha da página), com o cache só como reserva offline; arquivos do
   próprio app em stale-while-revalidate. Chamadas para fora (Apps Script
   de licenciamento, APIs de
   download, fontes, CDNs de vídeo) passam direto, sem interceptação.
   Atualização: subir o CACHE a cada mudança visível (nome, layout) — é o
   que faz o navegador instalar esta versão, apagar os caches antigos
   (inclusive os de versões com o nome antigo do app) e, na instalação,
   buscar a casca com cache:"reload", que ignora e renova o cache HTTP do
   aparelho. Sem isso, um celular com a página antiga em cache continuava
   mostrando a versão velha mesmo depois da correção publicada. */
var CACHE = "zinervideo-v16";
var SHELL = [
  "../index.html",
  "manifest.json",
  "lame.min.js",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
  "apple-touch-icon.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      // cache:"reload" em cada arquivo: nunca monta a casca nova a partir
      // de cópia velha do cache HTTP, e ainda renova esse cache — a
      // próxima abertura da página já pega a versão nova.
      return Promise.all(SHELL.map(function (url) {
        return fetch(url, { cache: "reload", credentials: "same-origin" })
          .then(function (response) {
            if (response && response.ok) return cache.put(url, response);
          })
          .catch(function () { /* arquivo opcional fora do ar: segue */ });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE ? null : caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;

  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      // cache:"no-cache" força revalidar com o servidor: sem isso o
      // navegador pode reusar a página antiga do cache HTTP por heurística
      // e o usuário fica preso numa versão velha.
      fetch(request, { cache: "no-cache" }).then(function (response) {
        var copy = response.clone();
        caches.open(CACHE).then(function (cache) {
          cache.put("../index.html", copy);
        });
        return response;
      }).catch(function () {
        return caches.match("../index.html");
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(function (cached) {
      var network = fetch(request, { cache: "no-cache" }).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) {
            cache.put(request, copy);
          });
        }
        return response;
      }).catch(function () {
        return cached;
      });
      return cached || network;
    })
  );
});
