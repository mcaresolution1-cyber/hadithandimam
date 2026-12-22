(() => {
  'use strict';
  let e,
    t,
    a,
    s = {
      googleAnalytics: 'googleAnalytics',
      precache: 'precache-v2',
      prefix: 'serwist',
      runtime: 'runtime',
      suffix: 'undefined' != typeof registration ? registration.scope : '',
    },
    r = (e) => [s.prefix, e, s.suffix].filter((e) => e && e.length > 0).join('-'),
    n = {
      updateDetails: (e) => {
        var t = (t) => {
          let a = e[t];
          'string' == typeof a && (s[t] = a);
        };
        for (let e of Object.keys(s)) t(e);
      },
      getGoogleAnalyticsName: (e) => e || r(s.googleAnalytics),
      getPrecacheName: (e) => e || r(s.precache),
      getRuntimeName: (e) => e || r(s.runtime),
    };
  var i = class extends Error {
    details;
    constructor(e, t) {
      (super(
        ((e, ...t) => {
          let a = e;
          return (t.length > 0 && (a += ` :: ${JSON.stringify(t)}`), a);
        })(e, t),
      ),
        (this.name = e),
        (this.details = t));
    }
  };
  function c(e) {
    return new Promise((t) => setTimeout(t, e));
  }
  let o = new Set();
  function l(e, t) {
    let a = new URL(e);
    for (let e of t) a.searchParams.delete(e);
    return a.href;
  }
  async function h(e, t, a, s) {
    let r = l(t.url, a);
    if (t.url === r) return e.match(t, s);
    let n = { ...s, ignoreSearch: !0 };
    for (let i of await e.keys(t, n)) if (r === l(i.url, a)) return e.match(i, s);
  }
  var u = class {
    promise;
    resolve;
    reject;
    constructor() {
      this.promise = new Promise((e, t) => {
        ((this.resolve = e), (this.reject = t));
      });
    }
  };
  let d = async () => {
      for (let e of o) await e();
    },
    m = '-precache-',
    f = async (e, t = m) => {
      let a = (await self.caches.keys()).filter(
        (a) => a.includes(t) && a.includes(self.registration.scope) && a !== e,
      );
      return (await Promise.all(a.map((e) => self.caches.delete(e))), a);
    },
    g = (e, t) => {
      let a = t();
      return (e.waitUntil(a), a);
    },
    w = (e, t) => t.some((t) => e instanceof t),
    p = new WeakMap(),
    y = new WeakMap(),
    _ = new WeakMap(),
    b = {
      get(e, t, a) {
        if (e instanceof IDBTransaction) {
          if ('done' === t) return p.get(e);
          if ('store' === t)
            return a.objectStoreNames[1] ? void 0 : a.objectStore(a.objectStoreNames[0]);
        }
        return v(e[t]);
      },
      set: (e, t, a) => ((e[t] = a), !0),
      has: (e, t) => (e instanceof IDBTransaction && ('done' === t || 'store' === t)) || t in e,
    };
  function v(e) {
    if (e instanceof IDBRequest) {
      let t = new Promise((t, a) => {
        let s = () => {
            (e.removeEventListener('success', r), e.removeEventListener('error', n));
          },
          r = () => {
            (t(v(e.result)), s());
          },
          n = () => {
            (a(e.error), s());
          };
        (e.addEventListener('success', r), e.addEventListener('error', n));
      });
      return (_.set(t, e), t);
    }
    if (y.has(e)) return y.get(e);
    let s = (function (e) {
      if ('function' == typeof e)
        return (
          a ||
          (a = [
            IDBCursor.prototype.advance,
            IDBCursor.prototype.continue,
            IDBCursor.prototype.continuePrimaryKey,
          ])
        ).includes(e)
          ? function (...t) {
              return (e.apply(x(this), t), v(this.request));
            }
          : function (...t) {
              return v(e.apply(x(this), t));
            };
      return (e instanceof IDBTransaction &&
        (function (e) {
          if (p.has(e)) return;
          let t = new Promise((t, a) => {
            let s = () => {
                (e.removeEventListener('complete', r),
                  e.removeEventListener('error', n),
                  e.removeEventListener('abort', n));
              },
              r = () => {
                (t(), s());
              },
              n = () => {
                (a(e.error || new DOMException('AbortError', 'AbortError')), s());
              };
            (e.addEventListener('complete', r),
              e.addEventListener('error', n),
              e.addEventListener('abort', n));
          });
          p.set(e, t);
        })(e),
      w(e, t || (t = [IDBDatabase, IDBObjectStore, IDBIndex, IDBCursor, IDBTransaction])))
        ? new Proxy(e, b)
        : e;
    })(e);
    return (s !== e && (y.set(e, s), _.set(s, e)), s);
  }
  let x = (e) => _.get(e);
  function R(e, t, { blocked: a, upgrade: s, blocking: r, terminated: n } = {}) {
    let i = indexedDB.open(e, t),
      c = v(i);
    return (
      s &&
        i.addEventListener('upgradeneeded', (e) => {
          s(v(i.result), e.oldVersion, e.newVersion, v(i.transaction), e);
        }),
      a && i.addEventListener('blocked', (e) => a(e.oldVersion, e.newVersion, e)),
      c
        .then((e) => {
          (n && e.addEventListener('close', () => n()),
            r && e.addEventListener('versionchange', (e) => r(e.oldVersion, e.newVersion, e)));
        })
        .catch(() => {}),
      c
    );
  }
  let E = ['get', 'getKey', 'getAll', 'getAllKeys', 'count'],
    q = ['put', 'add', 'delete', 'clear'],
    S = new Map();
  function D(e, t) {
    if (!(e instanceof IDBDatabase && !(t in e) && 'string' == typeof t)) return;
    if (S.get(t)) return S.get(t);
    let a = t.replace(/FromIndex$/, ''),
      s = t !== a,
      r = q.includes(a);
    if (!(a in (s ? IDBIndex : IDBObjectStore).prototype) || !(r || E.includes(a))) return;
    let n = async function (e, ...t) {
      let n = this.transaction(e, r ? 'readwrite' : 'readonly'),
        i = n.store;
      return (s && (i = i.index(t.shift())), (await Promise.all([i[a](...t), r && n.done]))[0]);
    };
    return (S.set(t, n), n);
  }
  b = ((e) => ({
    ...e,
    get: (t, a, s) => D(t, a) || e.get(t, a, s),
    has: (t, a) => !!D(t, a) || e.has(t, a),
  }))(b);
  let N = ['continue', 'continuePrimaryKey', 'advance'],
    C = {},
    P = new WeakMap(),
    T = new WeakMap(),
    A = {
      get(e, t) {
        if (!N.includes(t)) return e[t];
        let a = C[t];
        return (
          a ||
            (a = C[t] =
              function (...e) {
                P.set(this, T.get(this)[t](...e));
              }),
          a
        );
      },
    };
  async function* k(...e) {
    let t = this;
    if ((t instanceof IDBCursor || (t = await t.openCursor(...e)), !t)) return;
    let a = new Proxy(t, A);
    for (T.set(a, t), _.set(a, x(t)); t;)
      (yield a, (t = await (P.get(a) || t.continue())), P.delete(a));
  }
  function I(e, t) {
    return (
      (t === Symbol.asyncIterator && w(e, [IDBIndex, IDBObjectStore, IDBCursor])) ||
      ('iterate' === t && w(e, [IDBIndex, IDBObjectStore]))
    );
  }
  b = ((e) => ({
    ...e,
    get: (t, a, s) => (I(t, a) ? k : e.get(t, a, s)),
    has: (t, a) => I(t, a) || e.has(t, a),
  }))(b);
  let U = async (t, a) => {
      let s = null;
      if ((t.url && (s = new URL(t.url).origin), s !== self.location.origin))
        throw new i('cross-origin-copy-response', { origin: s });
      let r = t.clone(),
        n = { headers: new Headers(r.headers), status: r.status, statusText: r.statusText },
        c = a ? a(n) : n,
        o = !(function () {
          if (void 0 === e) {
            let t = new Response('');
            if ('body' in t)
              try {
                (new Response(t.body), (e = !0));
              } catch {
                e = !1;
              }
            e = !1;
          }
          return e;
        })()
          ? await r.blob()
          : r.body;
      return new Response(o, c);
    },
    L = 'requests',
    F = 'queueName';
  var M = class {
      _db = null;
      async addEntry(e) {
        let t = (await this.getDb()).transaction(L, 'readwrite', { durability: 'relaxed' });
        (await t.store.add(e), await t.done);
      }
      async getFirstEntryId() {
        return (await (await this.getDb()).transaction(L).store.openCursor())?.value.id;
      }
      async getAllEntriesByQueueName(e) {
        return (await (await this.getDb()).getAllFromIndex(L, F, IDBKeyRange.only(e))) || [];
      }
      async getEntryCountByQueueName(e) {
        return (await this.getDb()).countFromIndex(L, F, IDBKeyRange.only(e));
      }
      async deleteEntry(e) {
        await (await this.getDb()).delete(L, e);
      }
      async getFirstEntryByQueueName(e) {
        return await this.getEndEntryFromIndex(IDBKeyRange.only(e), 'next');
      }
      async getLastEntryByQueueName(e) {
        return await this.getEndEntryFromIndex(IDBKeyRange.only(e), 'prev');
      }
      async getEndEntryFromIndex(e, t) {
        return (await (await this.getDb()).transaction(L).store.index(F).openCursor(e, t))?.value;
      }
      async getDb() {
        return (
          this._db ||
            (this._db = await R('serwist-background-sync', 3, { upgrade: this._upgradeDb })),
          this._db
        );
      }
      _upgradeDb(e, t) {
        (t > 0 && t < 3 && e.objectStoreNames.contains(L) && e.deleteObjectStore(L),
          e
            .createObjectStore(L, { autoIncrement: !0, keyPath: 'id' })
            .createIndex(F, F, { unique: !1 }));
      }
    },
    O = class {
      _queueName;
      _queueDb;
      constructor(e) {
        ((this._queueName = e), (this._queueDb = new M()));
      }
      async pushEntry(e) {
        (delete e.id, (e.queueName = this._queueName), await this._queueDb.addEntry(e));
      }
      async unshiftEntry(e) {
        let t = await this._queueDb.getFirstEntryId();
        (t ? (e.id = t - 1) : delete e.id,
          (e.queueName = this._queueName),
          await this._queueDb.addEntry(e));
      }
      async popEntry() {
        return this._removeEntry(await this._queueDb.getLastEntryByQueueName(this._queueName));
      }
      async shiftEntry() {
        return this._removeEntry(await this._queueDb.getFirstEntryByQueueName(this._queueName));
      }
      async getAll() {
        return await this._queueDb.getAllEntriesByQueueName(this._queueName);
      }
      async size() {
        return await this._queueDb.getEntryCountByQueueName(this._queueName);
      }
      async deleteEntry(e) {
        await this._queueDb.deleteEntry(e);
      }
      async _removeEntry(e) {
        return (e && (await this.deleteEntry(e.id)), e);
      }
    };
  let B = [
    'method',
    'referrer',
    'referrerPolicy',
    'mode',
    'credentials',
    'cache',
    'redirect',
    'integrity',
    'keepalive',
  ];
  var K = class e {
    _requestData;
    static async fromRequest(t) {
      let a = { url: t.url, headers: {} };
      for (let e of ('GET' !== t.method && (a.body = await t.clone().arrayBuffer()),
      t.headers.forEach((e, t) => {
        a.headers[t] = e;
      }),
      B))
        void 0 !== t[e] && (a[e] = t[e]);
      return new e(a);
    }
    constructor(e) {
      ('navigate' === e.mode && (e.mode = 'same-origin'), (this._requestData = e));
    }
    toObject() {
      let e = Object.assign({}, this._requestData);
      return (
        (e.headers = Object.assign({}, this._requestData.headers)),
        e.body && (e.body = e.body.slice(0)),
        e
      );
    }
    toRequest() {
      return new Request(this._requestData.url, this._requestData);
    }
    clone() {
      return new e(this.toObject());
    }
  };
  let W = 'serwist-background-sync',
    j = new Set(),
    $ = (e) => {
      let t = { request: new K(e.requestData).toRequest(), timestamp: e.timestamp };
      return (e.metadata && (t.metadata = e.metadata), t);
    };
  var H = class {
      _name;
      _onSync;
      _maxRetentionTime;
      _queueStore;
      _forceSyncFallback;
      _syncInProgress = !1;
      _requestsAddedDuringSync = !1;
      constructor(e, { forceSyncFallback: t, onSync: a, maxRetentionTime: s } = {}) {
        if (j.has(e)) throw new i('duplicate-queue-name', { name: e });
        (j.add(e),
          (this._name = e),
          (this._onSync = a || this.replayRequests),
          (this._maxRetentionTime = s || 10080),
          (this._forceSyncFallback = !!t),
          (this._queueStore = new O(this._name)),
          this._addSyncListener());
      }
      get name() {
        return this._name;
      }
      async pushRequest(e) {
        await this._addRequest(e, 'push');
      }
      async unshiftRequest(e) {
        await this._addRequest(e, 'unshift');
      }
      async popRequest() {
        return this._removeRequest('pop');
      }
      async shiftRequest() {
        return this._removeRequest('shift');
      }
      async getAll() {
        let e = await this._queueStore.getAll(),
          t = Date.now(),
          a = [];
        for (let s of e) {
          let e = 60 * this._maxRetentionTime * 1e3;
          t - s.timestamp > e ? await this._queueStore.deleteEntry(s.id) : a.push($(s));
        }
        return a;
      }
      async size() {
        return await this._queueStore.size();
      }
      async _addRequest({ request: e, metadata: t, timestamp: a = Date.now() }, s) {
        let r = { requestData: (await K.fromRequest(e.clone())).toObject(), timestamp: a };
        switch ((t && (r.metadata = t), s)) {
          case 'push':
            await this._queueStore.pushEntry(r);
            break;
          case 'unshift':
            await this._queueStore.unshiftEntry(r);
        }
        this._syncInProgress ? (this._requestsAddedDuringSync = !0) : await this.registerSync();
      }
      async _removeRequest(e) {
        let t,
          a = Date.now();
        switch (e) {
          case 'pop':
            t = await this._queueStore.popEntry();
            break;
          case 'shift':
            t = await this._queueStore.shiftEntry();
        }
        if (t) {
          let s = 60 * this._maxRetentionTime * 1e3;
          return a - t.timestamp > s ? this._removeRequest(e) : $(t);
        }
      }
      async replayRequests() {
        let e;
        for (; (e = await this.shiftRequest());)
          try {
            await fetch(e.request.clone());
          } catch {
            throw (
              await this.unshiftRequest(e),
              new i('queue-replay-failed', { name: this._name })
            );
          }
      }
      async registerSync() {
        if ('sync' in self.registration && !this._forceSyncFallback)
          try {
            await self.registration.sync.register(`${W}:${this._name}`);
          } catch (e) {}
      }
      _addSyncListener() {
        'sync' in self.registration && !this._forceSyncFallback
          ? self.addEventListener('sync', (e) => {
              if (e.tag === `${W}:${this._name}`) {
                let t = async () => {
                  let t;
                  this._syncInProgress = !0;
                  try {
                    await this._onSync({ queue: this });
                  } catch (e) {
                    if (e instanceof Error) throw e;
                  } finally {
                    (this._requestsAddedDuringSync &&
                      !(t && !e.lastChance) &&
                      (await this.registerSync()),
                      (this._syncInProgress = !1),
                      (this._requestsAddedDuringSync = !1));
                  }
                };
                e.waitUntil(t());
              }
            })
          : this._onSync({ queue: this });
      }
      static get _queueNames() {
        return j;
      }
    },
    G = class {
      _queue;
      constructor(e, t) {
        this._queue = new H(e, t);
      }
      async fetchDidFail({ request: e }) {
        await this._queue.pushRequest({ request: e });
      }
    };
  let Q = {
    cacheWillUpdate: async ({ response: e }) => (200 === e.status || 0 === e.status ? e : null),
  };
  function V(e) {
    return 'string' == typeof e ? new Request(e) : e;
  }
  var z = class {
      event;
      request;
      url;
      params;
      _cacheKeys = {};
      _strategy;
      _handlerDeferred;
      _extendLifetimePromises;
      _plugins;
      _pluginStateMap;
      constructor(e, t) {
        for (let a of ((this.event = t.event),
        (this.request = t.request),
        t.url && ((this.url = t.url), (this.params = t.params)),
        (this._strategy = e),
        (this._handlerDeferred = new u()),
        (this._extendLifetimePromises = []),
        (this._plugins = [...e.plugins]),
        (this._pluginStateMap = new Map()),
        this._plugins))
          this._pluginStateMap.set(a, {});
        this.event.waitUntil(this._handlerDeferred.promise);
      }
      async fetch(e) {
        let { event: t } = this,
          a = V(e),
          s = await this.getPreloadResponse();
        if (s) return s;
        let r = this.hasCallback('fetchDidFail') ? a.clone() : null;
        try {
          for (let e of this.iterateCallbacks('requestWillFetch'))
            a = await e({ request: a.clone(), event: t });
        } catch (e) {
          if (e instanceof Error)
            throw new i('plugin-error-request-will-fetch', { thrownErrorMessage: e.message });
        }
        let n = a.clone();
        try {
          let e;
          for (let s of ((e = await fetch(
            a,
            'navigate' === a.mode ? void 0 : this._strategy.fetchOptions,
          )),
          this.iterateCallbacks('fetchDidSucceed')))
            e = await s({ event: t, request: n, response: e });
          return e;
        } catch (e) {
          throw (
            r &&
              (await this.runCallbacks('fetchDidFail', {
                error: e,
                event: t,
                originalRequest: r.clone(),
                request: n.clone(),
              })),
            e
          );
        }
      }
      async fetchAndCachePut(e) {
        let t = await this.fetch(e),
          a = t.clone();
        return (this.waitUntil(this.cachePut(e, a)), t);
      }
      async cacheMatch(e) {
        let t,
          a = V(e),
          { cacheName: s, matchOptions: r } = this._strategy,
          n = await this.getCacheKey(a, 'read'),
          i = { ...r, cacheName: s };
        for (let e of ((t = await caches.match(n, i)),
        this.iterateCallbacks('cachedResponseWillBeUsed')))
          t =
            (await e({
              cacheName: s,
              matchOptions: r,
              cachedResponse: t,
              request: n,
              event: this.event,
            })) || void 0;
        return t;
      }
      async cachePut(e, t) {
        let a = V(e);
        await c(0);
        let s = await this.getCacheKey(a, 'write');
        if (!t)
          throw new i('cache-put-with-no-response', {
            url: new URL(String(s.url), location.href).href.replace(
              RegExp(`^${location.origin}`),
              '',
            ),
          });
        let r = await this._ensureResponseSafeToCache(t);
        if (!r) return !1;
        let { cacheName: n, matchOptions: o } = this._strategy,
          l = await self.caches.open(n),
          u = this.hasCallback('cacheDidUpdate'),
          m = u ? await h(l, s.clone(), ['__WB_REVISION__'], o) : null;
        try {
          await l.put(s, u ? r.clone() : r);
        } catch (e) {
          if (e instanceof Error) throw ('QuotaExceededError' === e.name && (await d()), e);
        }
        for (let e of this.iterateCallbacks('cacheDidUpdate'))
          await e({
            cacheName: n,
            oldResponse: m,
            newResponse: r.clone(),
            request: s,
            event: this.event,
          });
        return !0;
      }
      async getCacheKey(e, t) {
        let a = `${e.url} | ${t}`;
        if (!this._cacheKeys[a]) {
          let s = e;
          for (let e of this.iterateCallbacks('cacheKeyWillBeUsed'))
            s = V(await e({ mode: t, request: s, event: this.event, params: this.params }));
          this._cacheKeys[a] = s;
        }
        return this._cacheKeys[a];
      }
      hasCallback(e) {
        for (let t of this._strategy.plugins) if (e in t) return !0;
        return !1;
      }
      async runCallbacks(e, t) {
        for (let a of this.iterateCallbacks(e)) await a(t);
      }
      *iterateCallbacks(e) {
        for (let t of this._strategy.plugins)
          if ('function' == typeof t[e]) {
            let a = this._pluginStateMap.get(t),
              s = (s) => {
                let r = { ...s, state: a };
                return t[e](r);
              };
            yield s;
          }
      }
      waitUntil(e) {
        return (this._extendLifetimePromises.push(e), e);
      }
      async doneWaiting() {
        let e;
        for (; (e = this._extendLifetimePromises.shift());) await e;
      }
      destroy() {
        this._handlerDeferred.resolve(null);
      }
      async getPreloadResponse() {
        if (
          this.event instanceof FetchEvent &&
          'navigate' === this.event.request.mode &&
          'preloadResponse' in this.event
        )
          try {
            let e = await this.event.preloadResponse;
            if (e) return e;
          } catch (e) {
            return;
          }
      }
      async _ensureResponseSafeToCache(e) {
        let t = e,
          a = !1;
        for (let e of this.iterateCallbacks('cacheWillUpdate'))
          if (
            ((t = (await e({ request: this.request, response: t, event: this.event })) || void 0),
            (a = !0),
            !t)
          )
            break;
        return (!a && t && 200 !== t.status && (t = void 0), t);
      }
    },
    J = class {
      cacheName;
      plugins;
      fetchOptions;
      matchOptions;
      constructor(e = {}) {
        ((this.cacheName = n.getRuntimeName(e.cacheName)),
          (this.plugins = e.plugins || []),
          (this.fetchOptions = e.fetchOptions),
          (this.matchOptions = e.matchOptions));
      }
      handle(e) {
        let [t] = this.handleAll(e);
        return t;
      }
      handleAll(e) {
        e instanceof FetchEvent && (e = { event: e, request: e.request });
        let t = e.event,
          a = 'string' == typeof e.request ? new Request(e.request) : e.request,
          s = new z(
            this,
            e.url
              ? { event: t, request: a, url: e.url, params: e.params }
              : { event: t, request: a },
          ),
          r = this._getResponse(s, a, t);
        return [r, this._awaitComplete(r, s, a, t)];
      }
      async _getResponse(e, t, a) {
        let s;
        await e.runCallbacks('handlerWillStart', { event: a, request: t });
        try {
          if (((s = await this._handle(t, e)), void 0 === s || 'error' === s.type))
            throw new i('no-response', { url: t.url });
        } catch (r) {
          if (r instanceof Error) {
            for (let n of e.iterateCallbacks('handlerDidError'))
              if (void 0 !== (s = await n({ error: r, event: a, request: t }))) break;
          }
          if (!s) throw r;
        }
        for (let r of e.iterateCallbacks('handlerWillRespond'))
          s = await r({ event: a, request: t, response: s });
        return s;
      }
      async _awaitComplete(e, t, a, s) {
        let r, n;
        try {
          r = await e;
        } catch {}
        try {
          (await t.runCallbacks('handlerDidRespond', { event: s, request: a, response: r }),
            await t.doneWaiting());
        } catch (e) {
          e instanceof Error && (n = e);
        }
        if (
          (await t.runCallbacks('handlerDidComplete', {
            event: s,
            request: a,
            response: r,
            error: n,
          }),
          t.destroy(),
          n)
        )
          throw n;
      }
    },
    X = class extends J {
      _networkTimeoutSeconds;
      constructor(e = {}) {
        (super(e),
          this.plugins.some((e) => 'cacheWillUpdate' in e) || this.plugins.unshift(Q),
          (this._networkTimeoutSeconds = e.networkTimeoutSeconds || 0));
      }
      async _handle(e, t) {
        let a,
          s = [],
          r = [];
        if (this._networkTimeoutSeconds) {
          let { id: n, promise: i } = this._getTimeoutPromise({ request: e, logs: s, handler: t });
          ((a = n), r.push(i));
        }
        let n = this._getNetworkPromise({ timeoutId: a, request: e, logs: s, handler: t });
        r.push(n);
        let c = await t.waitUntil(
          (async () => (await t.waitUntil(Promise.race(r))) || (await n))(),
        );
        if (!c) throw new i('no-response', { url: e.url });
        return c;
      }
      _getTimeoutPromise({ request: e, logs: t, handler: a }) {
        let s;
        return {
          promise: new Promise((t) => {
            s = setTimeout(async () => {
              t(await a.cacheMatch(e));
            }, 1e3 * this._networkTimeoutSeconds);
          }),
          id: s,
        };
      }
      async _getNetworkPromise({ timeoutId: e, request: t, logs: a, handler: s }) {
        let r, n;
        try {
          n = await s.fetchAndCachePut(t);
        } catch (e) {
          e instanceof Error && (r = e);
        }
        return (e && clearTimeout(e), (r || !n) && (n = await s.cacheMatch(t)), n);
      }
    },
    Y = class extends J {
      _networkTimeoutSeconds;
      constructor(e = {}) {
        (super(e), (this._networkTimeoutSeconds = e.networkTimeoutSeconds || 0));
      }
      async _handle(e, t) {
        let a, s;
        try {
          let a = [t.fetch(e)];
          if (this._networkTimeoutSeconds) {
            let e = c(1e3 * this._networkTimeoutSeconds);
            a.push(e);
          }
          if (!(s = await Promise.race(a)))
            throw Error(
              `Timed out the network response after ${this._networkTimeoutSeconds} seconds.`,
            );
        } catch (e) {
          e instanceof Error && (a = e);
        }
        if (!s) throw new i('no-response', { url: e.url, error: a });
        return s;
      }
    };
  let Z = (e) => (e && 'object' == typeof e ? e : { handle: e });
  var ee = class {
      handler;
      match;
      method;
      catchHandler;
      constructor(e, t, a = 'GET') {
        ((this.handler = Z(t)), (this.match = e), (this.method = a));
      }
      setCatchHandler(e) {
        this.catchHandler = Z(e);
      }
    },
    et = class e extends J {
      _fallbackToNetwork;
      static defaultPrecacheCacheabilityPlugin = {
        cacheWillUpdate: async ({ response: e }) => (!e || e.status >= 400 ? null : e),
      };
      static copyRedirectedCacheableResponsesPlugin = {
        cacheWillUpdate: async ({ response: e }) => (e.redirected ? await U(e) : e),
      };
      constructor(t = {}) {
        ((t.cacheName = n.getPrecacheName(t.cacheName)),
          super(t),
          (this._fallbackToNetwork = !1 !== t.fallbackToNetwork),
          this.plugins.push(e.copyRedirectedCacheableResponsesPlugin));
      }
      async _handle(e, t) {
        let a = await t.getPreloadResponse();
        if (a) return a;
        let s = await t.cacheMatch(e);
        return (
          s ||
          (t.event && 'install' === t.event.type
            ? await this._handleInstall(e, t)
            : await this._handleFetch(e, t))
        );
      }
      async _handleFetch(e, t) {
        let a,
          s = t.params || {};
        if (this._fallbackToNetwork) {
          let r = s.integrity,
            n = e.integrity,
            i = !n || n === r;
          ((a = await t.fetch(
            new Request(e, { integrity: 'no-cors' !== e.mode ? n || r : void 0 }),
          )),
            r &&
              i &&
              'no-cors' !== e.mode &&
              (this._useDefaultCacheabilityPluginIfNeeded(), await t.cachePut(e, a.clone())));
        } else throw new i('missing-precache-entry', { cacheName: this.cacheName, url: e.url });
        return a;
      }
      async _handleInstall(e, t) {
        this._useDefaultCacheabilityPluginIfNeeded();
        let a = await t.fetch(e);
        if (!(await t.cachePut(e, a.clone())))
          throw new i('bad-precaching-response', { url: e.url, status: a.status });
        return a;
      }
      _useDefaultCacheabilityPluginIfNeeded() {
        let t = null,
          a = 0;
        for (let [s, r] of this.plugins.entries())
          r !== e.copyRedirectedCacheableResponsesPlugin &&
            (r === e.defaultPrecacheCacheabilityPlugin && (t = s), r.cacheWillUpdate && a++);
        0 === a
          ? this.plugins.push(e.defaultPrecacheCacheabilityPlugin)
          : a > 1 && null !== t && this.plugins.splice(t, 1);
      }
    },
    ea = class extends ee {
      _allowlist;
      _denylist;
      constructor(e, { allowlist: t = [/./], denylist: a = [] } = {}) {
        (super((e) => this._match(e), e), (this._allowlist = t), (this._denylist = a));
      }
      _match({ url: e, request: t }) {
        if (t && 'navigate' !== t.mode) return !1;
        let a = e.pathname + e.search;
        for (let e of this._denylist) if (e.test(a)) return !1;
        return !!this._allowlist.some((e) => e.test(a));
      }
    },
    es = class extends ee {
      constructor(e, t, a) {
        super(
          ({ url: t }) => {
            let a = e.exec(t.href);
            if (a) return t.origin !== location.origin && 0 !== a.index ? void 0 : a.slice(1);
          },
          t,
          a,
        );
      }
    };
  let er = (e) => {
    if (!e) throw new i('add-to-cache-list-unexpected-type', { entry: e });
    if ('string' == typeof e) {
      let t = new URL(e, location.href);
      return { cacheKey: t.href, url: t.href };
    }
    let { revision: t, url: a } = e;
    if (!a) throw new i('add-to-cache-list-unexpected-type', { entry: e });
    if (!t) {
      let e = new URL(a, location.href);
      return { cacheKey: e.href, url: e.href };
    }
    let s = new URL(a, location.href),
      r = new URL(a, location.href);
    return (s.searchParams.set('__WB_REVISION__', t), { cacheKey: s.href, url: r.href });
  };
  var en = class {
    updatedURLs = [];
    notUpdatedURLs = [];
    handlerWillStart = async ({ request: e, state: t }) => {
      t && (t.originalRequest = e);
    };
    cachedResponseWillBeUsed = async ({ event: e, state: t, cachedResponse: a }) => {
      if ('install' === e.type && t?.originalRequest && t.originalRequest instanceof Request) {
        let e = t.originalRequest.url;
        a ? this.notUpdatedURLs.push(e) : this.updatedURLs.push(e);
      }
      return a;
    };
  };
  let ei = async (e, t, a) => {
    let s = t.map((e, t) => ({ index: t, item: e })),
      r = async () => {
        let e = [];
        for (;;) {
          let t = s.pop();
          if (!t) return e;
          let r = await a(t.item);
          e.push({ result: r, index: t.index });
        }
      },
      n = Array(s.length);
    for (let t of await Promise.all(Array.from({ length: e }, r)))
      for (let e of t) n[e.index] = e.result;
    return n;
  };
  'undefined' != typeof navigator && /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  var ec = class {
      _statuses;
      _headers;
      constructor(e = {}) {
        ((this._statuses = e.statuses), e.headers && (this._headers = new Headers(e.headers)));
      }
      isResponseCacheable(e) {
        let t = !0;
        if ((this._statuses && (t = this._statuses.includes(e.status)), this._headers && t)) {
          for (let [a, s] of this._headers.entries())
            if (e.headers.get(a) !== s) {
              t = !1;
              break;
            }
        }
        return t;
      }
    },
    eo = class {
      _cacheableResponse;
      constructor(e) {
        this._cacheableResponse = new ec(e);
      }
      cacheWillUpdate = async ({ response: e }) =>
        this._cacheableResponse.isResponseCacheable(e) ? e : null;
    };
  let el = 'cache-entries',
    eh = (e) => {
      let t = new URL(e, location.href);
      return ((t.hash = ''), t.href);
    };
  var eu = class {
      _cacheName;
      _db = null;
      constructor(e) {
        this._cacheName = e;
      }
      _getId(e) {
        return `${this._cacheName}|${eh(e)}`;
      }
      _upgradeDb(e) {
        let t = e.createObjectStore(el, { keyPath: 'id' });
        (t.createIndex('cacheName', 'cacheName', { unique: !1 }),
          t.createIndex('timestamp', 'timestamp', { unique: !1 }));
      }
      _upgradeDbAndDeleteOldDbs(e) {
        (this._upgradeDb(e),
          this._cacheName &&
            (function (e, { blocked: t } = {}) {
              let a = indexedDB.deleteDatabase(e);
              (t && a.addEventListener('blocked', (e) => t(e.oldVersion, e)),
                v(a).then(() => void 0));
            })(this._cacheName));
      }
      async setTimestamp(e, t) {
        e = eh(e);
        let a = { id: this._getId(e), cacheName: this._cacheName, url: e, timestamp: t },
          s = (await this.getDb()).transaction(el, 'readwrite', { durability: 'relaxed' });
        (await s.store.put(a), await s.done);
      }
      async getTimestamp(e) {
        return (await (await this.getDb()).get(el, this._getId(e)))?.timestamp;
      }
      async expireEntries(e, t) {
        let a = await (
            await this.getDb()
          )
            .transaction(el, 'readwrite')
            .store.index('timestamp')
            .openCursor(null, 'prev'),
          s = [],
          r = 0;
        for (; a;) {
          let n = a.value;
          (n.cacheName === this._cacheName &&
            ((e && n.timestamp < e) || (t && r >= t) ? (a.delete(), s.push(n.url)) : r++),
            (a = await a.continue()));
        }
        return s;
      }
      async getDb() {
        return (
          this._db ||
            (this._db = await R('serwist-expiration', 1, {
              upgrade: this._upgradeDbAndDeleteOldDbs.bind(this),
            })),
          this._db
        );
      }
    },
    ed = class {
      _isRunning = !1;
      _rerunRequested = !1;
      _maxEntries;
      _maxAgeSeconds;
      _matchOptions;
      _cacheName;
      _timestampModel;
      constructor(e, t = {}) {
        ((this._maxEntries = t.maxEntries),
          (this._maxAgeSeconds = t.maxAgeSeconds),
          (this._matchOptions = t.matchOptions),
          (this._cacheName = e),
          (this._timestampModel = new eu(e)));
      }
      async expireEntries() {
        if (this._isRunning) {
          this._rerunRequested = !0;
          return;
        }
        this._isRunning = !0;
        let e = this._maxAgeSeconds ? Date.now() - 1e3 * this._maxAgeSeconds : 0,
          t = await this._timestampModel.expireEntries(e, this._maxEntries),
          a = await self.caches.open(this._cacheName);
        for (let e of t) await a.delete(e, this._matchOptions);
        ((this._isRunning = !1),
          this._rerunRequested && ((this._rerunRequested = !1), this.expireEntries()));
      }
      async updateTimestamp(e) {
        await this._timestampModel.setTimestamp(e, Date.now());
      }
      async isURLExpired(e) {
        if (!this._maxAgeSeconds) return !1;
        let t = await this._timestampModel.getTimestamp(e),
          a = Date.now() - 1e3 * this._maxAgeSeconds;
        return void 0 === t || t < a;
      }
      async delete() {
        ((this._rerunRequested = !1), await this._timestampModel.expireEntries(1 / 0));
      }
    },
    em = class {
      _config;
      _cacheExpirations;
      constructor(e = {}) {
        var t;
        ((this._config = e),
          (this._cacheExpirations = new Map()),
          this._config.maxAgeFrom || (this._config.maxAgeFrom = 'last-fetched'),
          this._config.purgeOnQuotaError && ((t = () => this.deleteCacheAndMetadata()), o.add(t)));
      }
      _getCacheExpiration(e) {
        if (e === n.getRuntimeName()) throw new i('expire-custom-caches-only');
        let t = this._cacheExpirations.get(e);
        return (t || ((t = new ed(e, this._config)), this._cacheExpirations.set(e, t)), t);
      }
      cachedResponseWillBeUsed({ event: e, cacheName: t, request: a, cachedResponse: s }) {
        if (!s) return null;
        let r = this._isResponseDateFresh(s),
          n = this._getCacheExpiration(t),
          i = 'last-used' === this._config.maxAgeFrom,
          c = (async () => {
            (i && (await n.updateTimestamp(a.url)), await n.expireEntries());
          })();
        try {
          e.waitUntil(c);
        } catch {}
        return r ? s : null;
      }
      _isResponseDateFresh(e) {
        if ('last-used' === this._config.maxAgeFrom) return !0;
        let t = Date.now();
        if (!this._config.maxAgeSeconds) return !0;
        let a = this._getDateHeaderTimestamp(e);
        return null === a || a >= t - 1e3 * this._config.maxAgeSeconds;
      }
      _getDateHeaderTimestamp(e) {
        if (!e.headers.has('date')) return null;
        let t = new Date(e.headers.get('date')).getTime();
        return Number.isNaN(t) ? null : t;
      }
      async cacheDidUpdate({ cacheName: e, request: t }) {
        let a = this._getCacheExpiration(e);
        (await a.updateTimestamp(t.url), await a.expireEntries());
      }
      async deleteCacheAndMetadata() {
        for (let [e, t] of this._cacheExpirations) (await self.caches.delete(e), await t.delete());
        this._cacheExpirations = new Map();
      }
    };
  let ef = /^\/(\w+\/)?collect/,
    eg = ({ serwist: e, cacheName: t, ...a }) => {
      let s = n.getGoogleAnalyticsName(t),
        r = new G('serwist-google-analytics', {
          maxRetentionTime: 2880,
          onSync: (
            (e) =>
            async ({ queue: t }) => {
              let a;
              for (; (a = await t.shiftRequest());) {
                let { request: s, timestamp: r } = a,
                  n = new URL(s.url);
                try {
                  let t =
                      'POST' === s.method
                        ? new URLSearchParams(await s.clone().text())
                        : n.searchParams,
                    a = r - (Number(t.get('qt')) || 0),
                    i = Date.now() - a;
                  if ((t.set('qt', String(i)), e.parameterOverrides))
                    for (let a of Object.keys(e.parameterOverrides)) {
                      let s = e.parameterOverrides[a];
                      t.set(a, s);
                    }
                  ('function' == typeof e.hitFilter && e.hitFilter.call(null, t),
                    await fetch(
                      new Request(n.origin + n.pathname, {
                        body: t.toString(),
                        method: 'POST',
                        mode: 'cors',
                        credentials: 'omit',
                        headers: { 'Content-Type': 'text/plain' },
                      }),
                    ));
                } catch (e) {
                  throw (await t.unshiftRequest(a), e);
                }
              }
            }
          )(a),
        });
      for (let t of [
        new ee(
          ({ url: e }) => 'www.googletagmanager.com' === e.hostname && '/gtm.js' === e.pathname,
          new X({ cacheName: s }),
          'GET',
        ),
        new ee(
          ({ url: e }) =>
            'www.google-analytics.com' === e.hostname && '/analytics.js' === e.pathname,
          new X({ cacheName: s }),
          'GET',
        ),
        new ee(
          ({ url: e }) => 'www.googletagmanager.com' === e.hostname && '/gtag/js' === e.pathname,
          new X({ cacheName: s }),
          'GET',
        ),
        ...((e) => {
          let t = ({ url: e }) => 'www.google-analytics.com' === e.hostname && ef.test(e.pathname),
            a = new Y({ plugins: [e] });
          return [new ee(t, a, 'GET'), new ee(t, a, 'POST')];
        })(r),
      ])
        e.registerRoute(t);
    };
  var ew = class {
    _fallbackUrls;
    _serwist;
    constructor({ fallbackUrls: e, serwist: t }) {
      ((this._fallbackUrls = e), (this._serwist = t));
    }
    async handlerDidError(e) {
      for (let t of this._fallbackUrls)
        if ('string' == typeof t) {
          let e = await this._serwist.matchPrecache(t);
          if (void 0 !== e) return e;
        } else if (t.matcher(e)) {
          let e = await this._serwist.matchPrecache(t.url);
          if (void 0 !== e) return e;
        }
    }
  };
  let ep = async (e, t) => {
    try {
      if (206 === t.status) return t;
      let a = e.headers.get('range');
      if (!a) throw new i('no-range-header');
      let s = ((e) => {
          let t = e.trim().toLowerCase();
          if (!t.startsWith('bytes='))
            throw new i('unit-must-be-bytes', { normalizedRangeHeader: t });
          if (t.includes(',')) throw new i('single-range-only', { normalizedRangeHeader: t });
          let a = /(\d*)-(\d*)/.exec(t);
          if (!a || !(a[1] || a[2]))
            throw new i('invalid-range-values', { normalizedRangeHeader: t });
          return {
            start: '' === a[1] ? void 0 : Number(a[1]),
            end: '' === a[2] ? void 0 : Number(a[2]),
          };
        })(a),
        r = await t.blob(),
        n = ((e, t, a) => {
          let s,
            r,
            n = e.size;
          if ((a && a > n) || (t && t < 0))
            throw new i('range-not-satisfiable', { size: n, end: a, start: t });
          return (
            void 0 !== t && void 0 !== a
              ? ((s = t), (r = a + 1))
              : void 0 !== t && void 0 === a
                ? ((s = t), (r = n))
                : void 0 !== a && void 0 === t && ((s = n - a), (r = n)),
            { start: s, end: r }
          );
        })(r, s.start, s.end),
        c = r.slice(n.start, n.end),
        o = c.size,
        l = new Response(c, { status: 206, statusText: 'Partial Content', headers: t.headers });
      return (
        l.headers.set('Content-Length', String(o)),
        l.headers.set('Content-Range', `bytes ${n.start}-${n.end - 1}/${r.size}`),
        l
      );
    } catch (e) {
      return new Response('', { status: 416, statusText: 'Range Not Satisfiable' });
    }
  };
  var ey = class {
      cachedResponseWillBeUsed = async ({ request: e, cachedResponse: t }) =>
        t && e.headers.has('range') ? await ep(e, t) : t;
    },
    e_ = class extends J {
      async _handle(e, t) {
        let a,
          s = await t.cacheMatch(e);
        if (s);
        else
          try {
            s = await t.fetchAndCachePut(e);
          } catch (e) {
            e instanceof Error && (a = e);
          }
        if (!s) throw new i('no-response', { url: e.url, error: a });
        return s;
      }
    },
    eb = class extends J {
      constructor(e = {}) {
        (super(e), this.plugins.some((e) => 'cacheWillUpdate' in e) || this.plugins.unshift(Q));
      }
      async _handle(e, t) {
        let a,
          s = t.fetchAndCachePut(e).catch(() => {});
        t.waitUntil(s);
        let r = await t.cacheMatch(e);
        if (r);
        else
          try {
            r = await s;
          } catch (e) {
            e instanceof Error && (a = e);
          }
        if (!r) throw new i('no-response', { url: e.url, error: a });
        return r;
      }
    },
    ev = class extends ee {
      constructor(e, t) {
        super(({ request: a }) => {
          let s = e.getUrlsToPrecacheKeys();
          for (let r of (function* (
            e,
            {
              directoryIndex: t = 'index.html',
              ignoreURLParametersMatching: a = [/^utm_/, /^fbclid$/],
              cleanURLs: s = !0,
              urlManipulation: r,
            } = {},
          ) {
            let n = new URL(e, location.href);
            ((n.hash = ''), yield n.href);
            let i = ((e, t = []) => {
              for (let a of [...e.searchParams.keys()])
                t.some((e) => e.test(a)) && e.searchParams.delete(a);
              return e;
            })(n, a);
            if ((yield i.href, t && i.pathname.endsWith('/'))) {
              let e = new URL(i.href);
              ((e.pathname += t), yield e.href);
            }
            if (s) {
              let e = new URL(i.href);
              ((e.pathname += '.html'), yield e.href);
            }
            if (r) for (let e of r({ url: n })) yield e.href;
          })(a.url, t)) {
            let t = s.get(r);
            if (t) return { cacheKey: t, integrity: e.getIntegrityForPrecacheKey(t) };
          }
        }, e.precacheStrategy);
      }
    },
    ex = class {
      _precacheController;
      constructor({ precacheController: e }) {
        this._precacheController = e;
      }
      cacheKeyWillBeUsed = async ({ request: e, params: t }) => {
        let a = t?.cacheKey || this._precacheController.getPrecacheKeyForUrl(e.url);
        return a ? new Request(a, { headers: e.headers }) : e;
      };
    },
    eR = class {
      _urlsToCacheKeys = new Map();
      _urlsToCacheModes = new Map();
      _cacheKeysToIntegrities = new Map();
      _concurrentPrecaching;
      _precacheStrategy;
      _routes;
      _defaultHandlerMap;
      _catchHandler;
      _requestRules;
      constructor({
        precacheEntries: e,
        precacheOptions: t,
        skipWaiting: a = !1,
        importScripts: s,
        navigationPreload: r = !1,
        cacheId: i,
        clientsClaim: c = !1,
        runtimeCaching: o,
        offlineAnalyticsConfig: l,
        disableDevLogs: h = !1,
        fallbacks: u,
        requestRules: d,
      } = {}) {
        var m, g;
        let {
          precacheStrategyOptions: w,
          precacheRouteOptions: p,
          precacheMiscOptions: y,
        } = ((e, t = {}) => {
          let {
            cacheName: a,
            plugins: s = [],
            fetchOptions: r,
            matchOptions: i,
            fallbackToNetwork: c,
            directoryIndex: o,
            ignoreURLParametersMatching: l,
            cleanURLs: h,
            urlManipulation: u,
            cleanupOutdatedCaches: d,
            concurrency: m = 10,
            navigateFallback: f,
            navigateFallbackAllowlist: g,
            navigateFallbackDenylist: w,
          } = t ?? {};
          return {
            precacheStrategyOptions: {
              cacheName: n.getPrecacheName(a),
              plugins: [...s, new ex({ precacheController: e })],
              fetchOptions: r,
              matchOptions: i,
              fallbackToNetwork: c,
            },
            precacheRouteOptions: {
              directoryIndex: o,
              ignoreURLParametersMatching: l,
              cleanURLs: h,
              urlManipulation: u,
            },
            precacheMiscOptions: {
              cleanupOutdatedCaches: d,
              concurrency: m,
              navigateFallback: f,
              navigateFallbackAllowlist: g,
              navigateFallbackDenylist: w,
            },
          };
        })(this, t);
        if (
          ((this._concurrentPrecaching = y.concurrency),
          (this._precacheStrategy = new et(w)),
          (this._routes = new Map()),
          (this._defaultHandlerMap = new Map()),
          (this._requestRules = d),
          (this.handleInstall = this.handleInstall.bind(this)),
          (this.handleActivate = this.handleActivate.bind(this)),
          (this.handleFetch = this.handleFetch.bind(this)),
          (this.handleCache = this.handleCache.bind(this)),
          s && s.length > 0 && self.importScripts(...s),
          r &&
            self.registration?.navigationPreload &&
            self.addEventListener('activate', (e) => {
              e.waitUntil(self.registration.navigationPreload.enable().then(() => {}));
            }),
          void 0 !== i && ((m = { prefix: i }), n.updateDetails(m)),
          a
            ? self.skipWaiting()
            : self.addEventListener('message', (e) => {
                e.data && 'SKIP_WAITING' === e.data.type && self.skipWaiting();
              }),
          c && self.addEventListener('activate', () => self.clients.claim()),
          e && e.length > 0 && this.addToPrecacheList(e),
          y.cleanupOutdatedCaches &&
            ((g = w.cacheName),
            self.addEventListener('activate', (e) => {
              e.waitUntil(f(n.getPrecacheName(g)).then((e) => {}));
            })),
          this.registerRoute(new ev(this, p)),
          y.navigateFallback &&
            this.registerRoute(
              new ea(this.createHandlerBoundToUrl(y.navigateFallback), {
                allowlist: y.navigateFallbackAllowlist,
                denylist: y.navigateFallbackDenylist,
              }),
            ),
          void 0 !== l &&
            ('boolean' == typeof l ? l && eg({ serwist: this }) : eg({ ...l, serwist: this })),
          void 0 !== o)
        ) {
          if (void 0 !== u) {
            let e = new ew({ fallbackUrls: u.entries, serwist: this });
            o.forEach((t) => {
              t.handler instanceof J &&
                !t.handler.plugins.some((e) => 'handlerDidError' in e) &&
                t.handler.plugins.push(e);
            });
          }
          for (let e of o) this.registerCapture(e.matcher, e.handler, e.method);
        }
        h && (self.__WB_DISABLE_DEV_LOGS = !0);
      }
      get precacheStrategy() {
        return this._precacheStrategy;
      }
      get routes() {
        return this._routes;
      }
      addEventListeners() {
        (self.addEventListener('install', this.handleInstall),
          self.addEventListener('activate', this.handleActivate),
          self.addEventListener('fetch', this.handleFetch),
          self.addEventListener('message', this.handleCache));
      }
      addToPrecacheList(e) {
        let t = [];
        for (let a of e) {
          'string' == typeof a
            ? t.push(a)
            : a && !a.integrity && void 0 === a.revision && t.push(a.url);
          let { cacheKey: e, url: s } = er(a),
            r = 'string' != typeof a && a.revision ? 'reload' : 'default';
          if (this._urlsToCacheKeys.has(s) && this._urlsToCacheKeys.get(s) !== e)
            throw new i('add-to-cache-list-conflicting-entries', {
              firstEntry: this._urlsToCacheKeys.get(s),
              secondEntry: e,
            });
          if ('string' != typeof a && a.integrity) {
            if (
              this._cacheKeysToIntegrities.has(e) &&
              this._cacheKeysToIntegrities.get(e) !== a.integrity
            )
              throw new i('add-to-cache-list-conflicting-integrities', { url: s });
            this._cacheKeysToIntegrities.set(e, a.integrity);
          }
          (this._urlsToCacheKeys.set(s, e), this._urlsToCacheModes.set(s, r));
        }
        t.length > 0 &&
          console.warn(`Serwist is precaching URLs without revision info: ${t.join(', ')}
This is generally NOT safe. Learn more at https://bit.ly/wb-precache`);
      }
      handleInstall(e) {
        return (
          this.registerRequestRules(e),
          g(e, async () => {
            let t = new en();
            (this.precacheStrategy.plugins.push(t),
              await ei(
                this._concurrentPrecaching,
                Array.from(this._urlsToCacheKeys.entries()),
                async ([t, a]) => {
                  let s = this._cacheKeysToIntegrities.get(a),
                    r = this._urlsToCacheModes.get(t),
                    n = new Request(t, { integrity: s, cache: r, credentials: 'same-origin' });
                  await Promise.all(
                    this.precacheStrategy.handleAll({
                      event: e,
                      request: n,
                      url: new URL(n.url),
                      params: { cacheKey: a },
                    }),
                  );
                },
              ));
            let { updatedURLs: a, notUpdatedURLs: s } = t;
            return { updatedURLs: a, notUpdatedURLs: s };
          })
        );
      }
      async registerRequestRules(e) {
        if (this._requestRules && e?.addRoutes)
          try {
            (await e.addRoutes(this._requestRules), (this._requestRules = void 0));
          } catch (e) {
            throw e;
          }
      }
      handleActivate(e) {
        return g(e, async () => {
          let e = await self.caches.open(this.precacheStrategy.cacheName),
            t = await e.keys(),
            a = new Set(this._urlsToCacheKeys.values()),
            s = [];
          for (let r of t) a.has(r.url) || (await e.delete(r), s.push(r.url));
          return { deletedCacheRequests: s };
        });
      }
      handleFetch(e) {
        let { request: t } = e,
          a = this.handleRequest({ request: t, event: e });
        a && e.respondWith(a);
      }
      handleCache(e) {
        if (e.data && 'CACHE_URLS' === e.data.type) {
          let { payload: t } = e.data,
            a = Promise.all(
              t.urlsToCache.map((t) => {
                let a;
                return (
                  (a = 'string' == typeof t ? new Request(t) : new Request(...t)),
                  this.handleRequest({ request: a, event: e })
                );
              }),
            );
          (e.waitUntil(a), e.ports?.[0] && a.then(() => e.ports[0].postMessage(!0)));
        }
      }
      setDefaultHandler(e, t = 'GET') {
        this._defaultHandlerMap.set(t, Z(e));
      }
      setCatchHandler(e) {
        this._catchHandler = Z(e);
      }
      registerCapture(e, t, a) {
        let s = ((e, t, a) => {
          if ('string' == typeof e) {
            let s = new URL(e, location.href);
            return new ee(({ url: e }) => e.href === s.href, t, a);
          }
          if (e instanceof RegExp) return new es(e, t, a);
          if ('function' == typeof e) return new ee(e, t, a);
          if (e instanceof ee) return e;
          throw new i('unsupported-route-type', {
            moduleName: 'serwist',
            funcName: 'parseRoute',
            paramName: 'capture',
          });
        })(e, t, a);
        return (this.registerRoute(s), s);
      }
      registerRoute(e) {
        (this._routes.has(e.method) || this._routes.set(e.method, []),
          this._routes.get(e.method).push(e));
      }
      unregisterRoute(e) {
        if (!this._routes.has(e.method))
          throw new i('unregister-route-but-not-found-with-method', { method: e.method });
        let t = this._routes.get(e.method).indexOf(e);
        if (t > -1) this._routes.get(e.method).splice(t, 1);
        else throw new i('unregister-route-route-not-registered');
      }
      getUrlsToPrecacheKeys() {
        return this._urlsToCacheKeys;
      }
      getPrecachedUrls() {
        return [...this._urlsToCacheKeys.keys()];
      }
      getPrecacheKeyForUrl(e) {
        let t = new URL(e, location.href);
        return this._urlsToCacheKeys.get(t.href);
      }
      getIntegrityForPrecacheKey(e) {
        return this._cacheKeysToIntegrities.get(e);
      }
      async matchPrecache(e) {
        let t = e instanceof Request ? e.url : e,
          a = this.getPrecacheKeyForUrl(t);
        if (a) return (await self.caches.open(this.precacheStrategy.cacheName)).match(a);
      }
      createHandlerBoundToUrl(e) {
        let t = this.getPrecacheKeyForUrl(e);
        if (!t) throw new i('non-precached-url', { url: e });
        return (a) => (
          (a.request = new Request(e)),
          (a.params = { cacheKey: t, ...a.params }),
          this.precacheStrategy.handle(a)
        );
      }
      handleRequest({ request: e, event: t }) {
        let a,
          s = new URL(e.url, location.href);
        if (!s.protocol.startsWith('http')) return;
        let r = s.origin === location.origin,
          { params: n, route: i } = this.findMatchingRoute({
            event: t,
            request: e,
            sameOrigin: r,
            url: s,
          }),
          c = i?.handler,
          o = e.method;
        if ((!c && this._defaultHandlerMap.has(o) && (c = this._defaultHandlerMap.get(o)), !c))
          return;
        try {
          a = c.handle({ url: s, request: e, event: t, params: n });
        } catch (e) {
          a = Promise.reject(e);
        }
        let l = i?.catchHandler;
        return (
          a instanceof Promise &&
            (this._catchHandler || l) &&
            (a = a.catch(async (a) => {
              if (l)
                try {
                  return await l.handle({ url: s, request: e, event: t, params: n });
                } catch (e) {
                  e instanceof Error && (a = e);
                }
              if (this._catchHandler)
                return this._catchHandler.handle({ url: s, request: e, event: t });
              throw a;
            })),
          a
        );
      }
      findMatchingRoute({ url: e, sameOrigin: t, request: a, event: s }) {
        for (let r of this._routes.get(a.method) || []) {
          let n,
            i = r.match({ url: e, sameOrigin: t, request: a, event: s });
          if (i)
            return (
              (Array.isArray((n = i)) && 0 === n.length) ||
              (i.constructor === Object && 0 === Object.keys(i).length)
                ? (n = void 0)
                : 'boolean' == typeof i && (n = void 0),
              { route: r, params: n }
            );
        }
        return {};
      }
    };
  let eE = { rscPrefetch: 'pages-rsc-prefetch', rsc: 'pages-rsc', html: 'pages' },
    eq = [
      {
        matcher: /^https:\/\/fonts\.(?:gstatic)\.com\/.*/i,
        handler: new e_({
          cacheName: 'google-fonts-webfonts',
          plugins: [new em({ maxEntries: 4, maxAgeSeconds: 31536e3, maxAgeFrom: 'last-used' })],
        }),
      },
      {
        matcher: /^https:\/\/fonts\.(?:googleapis)\.com\/.*/i,
        handler: new eb({
          cacheName: 'google-fonts-stylesheets',
          plugins: [new em({ maxEntries: 4, maxAgeSeconds: 604800, maxAgeFrom: 'last-used' })],
        }),
      },
      {
        matcher: /\.(?:eot|otf|ttc|ttf|woff|woff2|font.css)$/i,
        handler: new eb({
          cacheName: 'static-font-assets',
          plugins: [new em({ maxEntries: 4, maxAgeSeconds: 604800, maxAgeFrom: 'last-used' })],
        }),
      },
      {
        matcher: /\.(?:jpg|jpeg|gif|png|svg|ico|webp)$/i,
        handler: new eb({
          cacheName: 'static-image-assets',
          plugins: [new em({ maxEntries: 64, maxAgeSeconds: 2592e3, maxAgeFrom: 'last-used' })],
        }),
      },
      {
        matcher: /\/_next\/static.+\.js$/i,
        handler: new e_({
          cacheName: 'next-static-js-assets',
          plugins: [new em({ maxEntries: 64, maxAgeSeconds: 86400, maxAgeFrom: 'last-used' })],
        }),
      },
      {
        matcher: /\/_next\/image\?url=.+$/i,
        handler: new eb({
          cacheName: 'next-image',
          plugins: [new em({ maxEntries: 64, maxAgeSeconds: 86400, maxAgeFrom: 'last-used' })],
        }),
      },
      {
        matcher: /\.(?:mp3|wav|ogg)$/i,
        handler: new e_({
          cacheName: 'static-audio-assets',
          plugins: [
            new em({ maxEntries: 32, maxAgeSeconds: 86400, maxAgeFrom: 'last-used' }),
            new ey(),
          ],
        }),
      },
      {
        matcher: /\.(?:mp4|webm)$/i,
        handler: new e_({
          cacheName: 'static-video-assets',
          plugins: [
            new em({ maxEntries: 32, maxAgeSeconds: 86400, maxAgeFrom: 'last-used' }),
            new ey(),
          ],
        }),
      },
      {
        matcher: /\.(?:js)$/i,
        handler: new eb({
          cacheName: 'static-js-assets',
          plugins: [new em({ maxEntries: 48, maxAgeSeconds: 86400, maxAgeFrom: 'last-used' })],
        }),
      },
      {
        matcher: /\.(?:css|less)$/i,
        handler: new eb({
          cacheName: 'static-style-assets',
          plugins: [new em({ maxEntries: 32, maxAgeSeconds: 86400, maxAgeFrom: 'last-used' })],
        }),
      },
      {
        matcher: /\/_next\/data\/.+\/.+\.json$/i,
        handler: new X({
          cacheName: 'next-data',
          plugins: [new em({ maxEntries: 32, maxAgeSeconds: 86400, maxAgeFrom: 'last-used' })],
        }),
      },
      {
        matcher: /\.(?:json|xml|csv)$/i,
        handler: new X({
          cacheName: 'static-data-assets',
          plugins: [new em({ maxEntries: 32, maxAgeSeconds: 86400, maxAgeFrom: 'last-used' })],
        }),
      },
      { matcher: /\/api\/auth\/.*/, handler: new Y({ networkTimeoutSeconds: 10 }) },
      {
        matcher: ({ sameOrigin: e, url: { pathname: t } }) => e && t.startsWith('/api/'),
        method: 'GET',
        handler: new X({
          cacheName: 'apis',
          plugins: [new em({ maxEntries: 16, maxAgeSeconds: 86400, maxAgeFrom: 'last-used' })],
          networkTimeoutSeconds: 10,
        }),
      },
      {
        matcher: ({ request: e, url: { pathname: t }, sameOrigin: a }) =>
          '1' === e.headers.get('RSC') &&
          '1' === e.headers.get('Next-Router-Prefetch') &&
          a &&
          !t.startsWith('/api/'),
        handler: new X({
          cacheName: eE.rscPrefetch,
          plugins: [new em({ maxEntries: 32, maxAgeSeconds: 86400 })],
        }),
      },
      {
        matcher: ({ request: e, url: { pathname: t }, sameOrigin: a }) =>
          '1' === e.headers.get('RSC') && a && !t.startsWith('/api/'),
        handler: new X({
          cacheName: eE.rsc,
          plugins: [new em({ maxEntries: 32, maxAgeSeconds: 86400 })],
        }),
      },
      {
        matcher: ({ request: e, url: { pathname: t }, sameOrigin: a }) =>
          e.headers.get('Content-Type')?.includes('text/html') && a && !t.startsWith('/api/'),
        handler: new X({
          cacheName: eE.html,
          plugins: [new em({ maxEntries: 32, maxAgeSeconds: 86400 })],
        }),
      },
      {
        matcher: ({ url: { pathname: e }, sameOrigin: t }) => t && !e.startsWith('/api/'),
        handler: new X({
          cacheName: 'others',
          plugins: [new em({ maxEntries: 32, maxAgeSeconds: 86400 })],
        }),
      },
      {
        matcher: ({ sameOrigin: e }) => !e,
        handler: new X({
          cacheName: 'cross-origin',
          plugins: [new em({ maxEntries: 32, maxAgeSeconds: 3600 })],
          networkTimeoutSeconds: 10,
        }),
      },
      { matcher: /.*/i, method: 'GET', handler: new Y() },
    ],
    eS = ['en', 'ur', 'ar'],
    eD = new eR({
      precacheEntries: [
        { revision: null, url: '/_next/static/chunks/1367-409364e609f4980f.js' },
        { revision: null, url: '/_next/static/chunks/1503-83e034c1bbcdf287.js' },
        { revision: null, url: '/_next/static/chunks/1687-daf3094a053f1048.js' },
        { revision: null, url: '/_next/static/chunks/1694-beb823f0e1188ec2.js' },
        { revision: null, url: '/_next/static/chunks/3200-a15e08c410a70d7f.js' },
        { revision: null, url: '/_next/static/chunks/3738-71ff0b266f7796db.js' },
        { revision: null, url: '/_next/static/chunks/452-8639eae6c5535be8.js' },
        { revision: null, url: '/_next/static/chunks/7007-24ca3bd425a0d2dc.js' },
        { revision: null, url: '/_next/static/chunks/70759efe-6c359b33abda58d6.js' },
        { revision: null, url: '/_next/static/chunks/8823-2cebe92ba58c0057.js' },
        { revision: null, url: '/_next/static/chunks/90-0a66a6587ad67294.js' },
        { revision: null, url: '/_next/static/chunks/9061-24e561f07feb0cb5.js' },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/book/%5Bslug%5D/%5Bvol%5D/%5Bsection%5D/%5Bchapter%5D/page-ae60bee23f32859b.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/book/%5Bslug%5D/%5Bvol%5D/page-c20eb4536443fe00.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/book/%5Bslug%5D/%5Bvol%5D/page/%5Bpage%5D/page-8e2cea7af5405171.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/book/%5Bslug%5D/page-12842ffa81b97029.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/design/page-efc30ff6bfd8cd02.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/duas/%5Bslug%5D/page-89da0e60098cb672.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/duas/page-c20eb4536443fe00.js',
        },
        { revision: null, url: '/_next/static/chunks/app/%5Blocale%5D/error-d9ee2fcbe1b18a5b.js' },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/forgot/page-6dee905d93090bf9.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/hadith/%5Bid%5D/og.png/route-c20eb4536443fe00.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/hadith/%5Bid%5D/page-ecc33a7e396c15e1.js',
        },
        { revision: null, url: '/_next/static/chunks/app/%5Blocale%5D/layout-a411a6494a37344e.js' },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/library/%5Bcategory%5D/page-c20eb4536443fe00.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/library/page-c20eb4536443fe00.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/manifest.webmanifest/route-c20eb4536443fe00.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/me/bookmarks/page-529457841369849e.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/me/downloads/page-446a7d315fa1201a.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/me/history/page-327610c33c940474.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/me/notes/page-63573c2aed1c0a06.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/me/page-2b514e5022bfefbd.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/narrator/%5Bid%5D/page-c20eb4536443fe00.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/not-found-c20eb4536443fe00.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/offline/page-16d26f2b610e2430.js',
        },
        { revision: null, url: '/_next/static/chunks/app/%5Blocale%5D/page-7a35cb96d84a2b6d.js' },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/quran/%5Bsurah%5D/page-b91e49b250a3546b.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/quran/page-c20eb4536443fe00.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/register/page-07f42d6b1aec1524.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/reset/page-d98999145149c2da.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/search/page-cc0636793a0c273e.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/settings/page-d514dd6288c11bb9.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/signin/page-52865f7423e846a0.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/sources/page-c20eb4536443fe00.js',
        },
        {
          revision: null,
          url: '/_next/static/chunks/app/%5Blocale%5D/verify/page-93b6d3dcc077de7d.js',
        },
        { revision: null, url: '/_next/static/chunks/app/_not-found/page-684fa48516a63a15.js' },
        { revision: null, url: '/_next/static/chunks/app/health/route-c20eb4536443fe00.js' },
        { revision: null, url: '/_next/static/chunks/app/robots.txt/route-c20eb4536443fe00.js' },
        { revision: null, url: '/_next/static/chunks/app/sitemap.xml/route-c20eb4536443fe00.js' },
        { revision: null, url: '/_next/static/chunks/framework-a05adbb50bb22f8b.js' },
        { revision: null, url: '/_next/static/chunks/main-004efe2125814d75.js' },
        { revision: null, url: '/_next/static/chunks/main-app-985f9c41e431a534.js' },
        { revision: null, url: '/_next/static/chunks/pages/_app-f576113ea11a788f.js' },
        { revision: null, url: '/_next/static/chunks/pages/_error-1d897d2cc14e4ea5.js' },
        {
          revision: '846118c33b2c0e922d7b3a7676f81f6f',
          url: '/_next/static/chunks/polyfills-42372ed130431b0a.js',
        },
        { revision: null, url: '/_next/static/chunks/webpack-54c60a0f81509d92.js' },
        { revision: null, url: '/_next/static/css/6f5a038b1f80aadf.css' },
        { revision: null, url: '/_next/static/css/f563badbb88cb922.css' },
        {
          revision: '6afdb9e568595fbda7f50d7a89b2c1e0',
          url: '/_next/static/kXKX-yuhPsgcdgUim6EJX/_buildManifest.js',
        },
        {
          revision: 'b6652df95db52feb4daf4eca35380933',
          url: '/_next/static/kXKX-yuhPsgcdgUim6EJX/_ssgManifest.js',
        },
        { revision: null, url: '/_next/static/media/amiri-arabic-400-normal.24e80ef3.woff2' },
        { revision: null, url: '/_next/static/media/amiri-arabic-400-normal.f3811773.woff' },
        { revision: null, url: '/_next/static/media/amiri-arabic-700-normal.0b63fe59.woff' },
        { revision: null, url: '/_next/static/media/amiri-arabic-700-normal.70542f03.woff2' },
        { revision: null, url: '/_next/static/media/amiri-latin-400-normal.61ffc436.woff' },
        { revision: null, url: '/_next/static/media/amiri-latin-400-normal.d2bff452.woff2' },
        { revision: null, url: '/_next/static/media/amiri-latin-700-normal.3c482608.woff2' },
        { revision: null, url: '/_next/static/media/amiri-latin-700-normal.5d331c1b.woff' },
        { revision: null, url: '/_next/static/media/amiri-latin-ext-400-normal.029a7baa.woff2' },
        { revision: null, url: '/_next/static/media/amiri-latin-ext-400-normal.e0b19c5c.woff' },
        { revision: null, url: '/_next/static/media/amiri-latin-ext-700-normal.1b4e14ab.woff' },
        { revision: null, url: '/_next/static/media/amiri-latin-ext-700-normal.5c0cab95.woff2' },
        { revision: null, url: '/_next/static/media/amiri-quran-arabic-400-normal.cf7a48f3.woff2' },
        { revision: null, url: '/_next/static/media/amiri-quran-arabic-400-normal.d6b11d9d.woff' },
        { revision: null, url: '/_next/static/media/amiri-quran-latin-400-normal.24277d4a.woff2' },
        { revision: null, url: '/_next/static/media/amiri-quran-latin-400-normal.79ad06e5.woff' },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-arabic-400-normal.38ca8bfd.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-arabic-400-normal.6f06c484.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-arabic-500-normal.0010010b.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-arabic-500-normal.eb266b38.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-cyrillic-ext-400-normal.7e80bdb7.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-cyrillic-ext-400-normal.ba4736c3.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-cyrillic-ext-500-normal.37bcaf02.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-cyrillic-ext-500-normal.48dbe66a.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-latin-400-normal.b6806de1.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-latin-400-normal.fd859050.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-latin-500-normal.9947ea32.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-latin-500-normal.eae03735.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-latin-ext-400-normal.0b719486.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-latin-ext-400-normal.ca5a110a.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-latin-ext-500-normal.6ef00920.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/ibm-plex-sans-arabic-latin-ext-500-normal.8f279c5d.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/inter-cyrillic-ext-wght-normal.561053c3.woff2',
        },
        { revision: null, url: '/_next/static/media/inter-cyrillic-wght-normal.d6a5f9c9.woff2' },
        { revision: null, url: '/_next/static/media/inter-greek-ext-wght-normal.872d8399.woff2' },
        { revision: null, url: '/_next/static/media/inter-greek-wght-normal.fde2fb75.woff2' },
        { revision: null, url: '/_next/static/media/inter-latin-ext-wght-normal.aff90176.woff2' },
        { revision: null, url: '/_next/static/media/inter-latin-wght-normal.f2603c3a.woff2' },
        { revision: null, url: '/_next/static/media/inter-vietnamese-wght-normal.b98f357a.woff2' },
        {
          revision: null,
          url: '/_next/static/media/noto-naskh-arabic-arabic-400-normal.53d3fce7.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-naskh-arabic-arabic-400-normal.c6602bcd.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-naskh-arabic-latin-400-normal.c6d2a242.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-naskh-arabic-latin-400-normal.fe85d6a8.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-naskh-arabic-latin-ext-400-normal.b7302735.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-naskh-arabic-latin-ext-400-normal.f2196607.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-naskh-arabic-math-400-normal.b656cd21.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-naskh-arabic-math-400-normal.fe7c14ac.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-naskh-arabic-symbols-400-normal.088fea9b.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-naskh-arabic-symbols-400-normal.698e4a89.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-nastaliq-urdu-arabic-400-normal.20091d30.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-nastaliq-urdu-arabic-400-normal.26118b7b.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-nastaliq-urdu-latin-400-normal.039f49b1.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-nastaliq-urdu-latin-400-normal.ff805f7c.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-nastaliq-urdu-latin-ext-400-normal.5cddd9f9.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/noto-nastaliq-urdu-latin-ext-400-normal.c66e8da1.woff',
        },
        {
          revision: null,
          url: '/_next/static/media/source-serif-4-cyrillic-ext-wght-normal.aff33289.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/source-serif-4-cyrillic-wght-normal.5fc8b187.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/source-serif-4-greek-wght-normal.b85e4c85.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/source-serif-4-latin-ext-wght-normal.ea80ea3f.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/source-serif-4-latin-wght-normal.251dbc47.woff2',
        },
        {
          revision: null,
          url: '/_next/static/media/source-serif-4-vietnamese-wght-normal.326736c9.woff2',
        },
        { revision: '1797939671603', url: '/ar/offline' },
        { revision: '1797939671603', url: '/en/offline' },
        { revision: '1797939671603', url: '/ur/offline' },
      ],
      skipWaiting: !1,
      clientsClaim: !0,
      navigationPreload: !0,
      runtimeCaching: [
        {
          matcher: (e) => {
            let { url: t, sameOrigin: a } = e;
            return a && /^\/api\/v1\/(me|auth|offline)(\/|$)/.test(t.pathname);
          },
          handler: new Y(),
        },
        {
          matcher: (e) => {
            let { request: t, url: a, sameOrigin: s } = e;
            return (
              s &&
              'navigate' === t.mode &&
              !/\/(signin|register|forgot|reset|verify)(\/|$)/.test(a.pathname)
            );
          },
          handler: new X({
            cacheName: 'pages',
            networkTimeoutSeconds: 4,
            plugins: [
              new eo({ statuses: [200] }),
              new em({ maxEntries: 300, maxAgeSeconds: 2592e3 }),
            ],
          }),
        },
        ...eq,
      ],
      fallbacks: {
        entries: eS.map((e) => ({
          url: '/'.concat(e, '/offline'),
          matcher: (t) => {
            let { request: a } = t;
            return (
              'document' === a.destination &&
              ((e) => {
                var t;
                return null !=
                  (t = eS.find(
                    (t) =>
                      e.pathname === '/'.concat(t) || e.pathname.startsWith('/'.concat(t, '/')),
                  ))
                  ? t
                  : 'en';
              })(new URL(a.url)) === e
            );
          },
        })),
      },
    });
  (self.addEventListener('message', (e) => {
    var t;
    (null == (t = e.data) ? void 0 : t.type) === 'SKIP_WAITING' && self.skipWaiting();
  }),
    self.addEventListener('push', (e) => {
      var t, a, s, r, n;
      let i = {};
      try {
        i = null != (a = null == (t = e.data) ? void 0 : t.json()) ? a : {};
      } catch (t) {
        i = { body: null == (s = e.data) ? void 0 : s.text() };
      }
      e.waitUntil(
        self.registration.showNotification(null != (r = i.title) ? r : 'Library', {
          body: i.body,
          icon: '/icons/icon-192.png',
          badge: '/icons/badge-96.png',
          tag: i.tag,
          data: { url: null != (n = i.url) ? n : '/' },
        }),
      );
    }),
    self.addEventListener('notificationclick', (e) => {
      var t, a;
      e.notification.close();
      let s = new URL(
        null != (a = null == (t = e.notification.data) ? void 0 : t.url) ? a : '/',
        self.location.origin,
      );
      s.origin === self.location.origin &&
        e.waitUntil(
          (async () => {
            let e = (await self.clients.matchAll({ type: 'window', includeUncontrolled: !0 })).find(
              (e) => new URL(e.url).pathname === s.pathname,
            );
            return e ? e.focus() : self.clients.openWindow(s.href);
          })(),
        );
    }),
    eD.addEventListeners());
})();
