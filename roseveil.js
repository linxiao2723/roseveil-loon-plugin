// Roseveil 保活脚本 (Loon)
// 模式由 $argument.mode 决定: capture | cron
const EMBY = "https://cfroseveilemby.xiaov8.com/emby";
const TGAPP = "https://userroseveilemby.xiaov8.com/tgapp/api";
const K = { token: "roseveil_emby_token", auth: "roseveil_emby_auth", init: "roseveil_init_data", item: "roseveil_item_id" };

function notify(title, sub, body) { $notification.post(title, sub || "", body || ""); }
function store(k, v) { if (v) $persistentStore.write(v, k); }
function read(k) { return $persistentStore.read(k); }

if (typeof $request !== "undefined" && $request && $request.headers) {
  // capture 模式: 拦截请求, 保存凭据到本地持久化存储, 不修改请求
  const h = $request.headers;
  const lower = {};
  Object.keys(h).forEach(k => lower[k.toLowerCase()] = h[k]);
  store(K.token, lower["x-emby-token"]);
  store(K.auth, lower["x-emby-authorization"]);
  store(K.init, lower["x-init-data"]);
  $done({});
} else {
  // cron 模式: 模拟观影 12 分钟后签到
  const token = read(K.token), auth = read(K.auth), init = read(K.init);
  if (!token || !init) { notify("Roseveil 保活", "缺少凭据", "先打开一次 Emby 和机器人网页让插件抓取凭据"); $done(); }
  else {
    const itemId = read(K.item) || "4323709";
    const sessionId = "roseveil" + Date.now();
    const headers = { "Content-Type": "application/json", "X-Emby-Token": token, "X-Emby-Authorization": auth || "" };
    const base = { ItemId: itemId, MediaSourceId: "mediasource_" + itemId, CanSeek: true, IsPaused: false, IsMuted: false, PlaylistIndex: 0, PlaylistLength: 1, PlaybackRate: 1.0, PlayMethod: "DirectStream", RepeatMode: "RepeatNone", PlaySessionId: sessionId, RunTimeTicks: 73170000000 };
    const post = (url, body, hdrs) => new Promise(res => $httpClient.post({ url, headers: hdrs || headers, body: JSON.stringify(body) }, (e, r, d) => res({ e, r, d })));
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    (async () => {
      await post(EMBY + "/Sessions/Playing", Object.assign({}, base, { PositionTicks: 0, NowPlayingQueue: [{ Id: itemId, PlaylistItemId: "playlistItem0" }] }));
      // 每 30 秒上报一次进度, 共 12 分钟 (真实时间, 避免快进被判无效)
      for (let i = 1; i <= 24; i++) {
        await sleep(30000);
        await post(EMBY + "/Sessions/Playing/Progress", Object.assign({}, base, { PositionTicks: i * 300000000, EventName: "TimeUpdate" }));
      }
      await post(EMBY + "/Sessions/Playing/Stopped", Object.assign({}, base, { PositionTicks: 7200000000 }));
      const ck = await post(TGAPP + "/checkin", {}, { "Content-Type": "application/json", "x-init-data": init });
      let msg = ck.d || "";
      try { msg = JSON.parse(ck.d).message || msg; } catch (_) {}
      notify("Roseveil 保活", ck.r && ck.r.status === 200 ? "完成" : "签到可能失败", msg || ("HTTP " + (ck.r && ck.r.status) + "，initData 可能过期，打开一次机器人网页刷新"));
      $done();
    })();
  }
}
