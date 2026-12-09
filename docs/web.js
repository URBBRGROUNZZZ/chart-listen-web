"use strict";
const assets = new Map();
async function json(url, options) {
  const r = await fetch(url, {signal: AbortSignal.timeout(12000), ...options});
  if (!r.ok) throw Error("数据暂不可用");
  return r.json();
}
function asset(name) {
  if (!assets.has(name)) assets.set(name, json(name + ".json").catch(e => {
    assets.delete(name);
    throw e;
  }));
  return assets.get(name);
}
async function apple(path, params) {
  const q = new URLSearchParams({country:"US", ...params});
  return (await json("https://itunes.apple.com/" + path + "?" + q)).results;
}
const compact = s => s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const songRows = rows => rows.filter(r => r.kind === "song").map(r => ({artist:r.artistName, title:r.trackName}));
async function previewOptions(song) {
  const artist = song.artist.split(/ featuring | feat\.? | with |, | & /i)[0];
  const title = song.title.split(/\s*\((?:feat|with)\b/i)[0];
  const rows = await apple("search", {entity:"song", limit:12, term:artist + " " + title});
  return rows.filter(r => r.previewUrl && compact(r.artistName).includes(compact(artist)) &&
    compact(r.trackName).startsWith(compact(title))).slice(0,4).map(r => ({
    type:"preview", url:r.previewUrl, link:r.trackViewUrl, label:"Apple Music 试听 · " + r.trackName + " · " + r.collectionName
  }));
}
async function videoOption(song) {
  const match = (await asset("videos"))[key(song)];
  return match && {type:"youtube", ...match};
}
const methods = {
  cached:asset, refresh:id => json(id + ".json", {cache:"no-cache"}), catalog:() => asset("classics"), jay:() => asset("jay"),
  findNames:term => apple("search", {entity:"musicArtist", limit:12, term}),
  byId:async id => songRows((await apple("lookup", {entity:"song", limit:70, id})).filter(r => r.artistId === id)),
  artist:async name => (await asset("artists"))[name] || songRows((await apple("search", {entity:"song", limit:45, term:name})).filter(r => compact(r.artistName) === compact(name))),
  versions:async raw => {
    const song = JSON.parse(raw);
    const [video, bili, previews] = await Promise.all([videoOption(song), asset("bili"), previewOptions(song).catch(() => [])]);
    return [...(video ? [video] : []), ...(bili[key(song)] || []), ...previews];
  }
};

let queue = [], cursor = 0, playbackContext = "", generation = 0;
let state = {}, player, watchdog, youtubeReady, audio;
const visual = document.getElementById("visual");
function resetMedia() {
  clearTimeout(watchdog);
  if (player) player.destroy();
  player = null;
  if (audio) {
    audio.onended = audio.onerror = audio.onplaying = audio.onpause = null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    audio = null;
  }
  visual.replaceChildren();
  visual.hidden = true;
}
function update(patch) {
  Object.assign(state, patch);
  statusUpdate(state);
  document.getElementById("toggle").hidden = state.type === "bili";
  document.querySelector(".timeline").hidden = state.type === "bili";
}
function loadYoutube() {
  if (window.YT?.Player) return Promise.resolve();
  if (!youtubeReady) youtubeReady = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      script.remove();
      youtubeReady = null;
      reject(Error("YouTube 连接失败"));
    };
    const timeout = setTimeout(fail, 9000);
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timeout); resolve(); };
    script.onerror = () => { clearTimeout(timeout); fail(); };
    script.src = "https://www.youtube.com/iframe_api";
    document.head.append(script);
  });
  return youtubeReady;
}
async function startPreview(ticket, option) {
  if (ticket !== generation) return;
  resetMedia();
  update({type:"preview", playing:false, loading:true, message:"正在读取 Apple Music 试听…", position:0, duration:0});
  try {
    option ||= (await previewOptions(state.track))[0];
    if (ticket !== generation) return;
    if (!option) throw Error();
    audio = new Audio(option.url);
    update({version:option.label, link:option.link});
    audio.onplaying = () => update({playing:true, loading:false, message:"Apple Music · 试听片段"});
    audio.onpause = () => update({playing:false, loading:false});
    audio.onended = () => advance(false);
    audio.onerror = () => update({playing:false, loading:false, message:"试听加载失败，点歌名可换版本"});
    await audio.play();
  } catch (e) {
    if (ticket === generation) update({loading:false, playing:false, message:e.name === "NotAllowedError" ? "点播放开始试听" : "暂无可播音源，点歌名可换版本"});
  }
}
async function start() {
  const ticket = ++generation;
  resetMedia();
  const track = queue[cursor];
  state = {track, context:playbackContext, loading:true, playing:false, position:0, duration:0, message:"正在加载…"};
  update({});
  localStorage.setItem("resume." + playbackContext, key(track));
  let option;
  try {
    option = JSON.parse(localStorage.getItem("version." + key(track))) || await videoOption(track) || (await asset("bili"))[key(track)]?.[0];
    if (ticket !== generation) return;
    if (!option || option.type === "preview") return startPreview(ticket, option);
    update({type:option.type, version:option.label});
    if (option.type === "bili") {
      const frame = document.createElement("iframe");
      frame.title = "哔哩哔哩播放器";
      frame.allow = "autoplay; fullscreen";
      frame.src = "https://player.bilibili.com/player.html?autoplay=1&danmaku=0&bvid=" + encodeURIComponent(option.id);
      visual.append(frame);
      visual.hidden = false;
      update({loading:false, message:"B 站 · 播放与进度请用视频内控件"});
      return;
    }
    await loadYoutube();
    if (ticket !== generation) return;
    const mount = document.createElement("div");
    visual.append(mount);
    visual.hidden = false;
    const fallback = () => { if (ticket === generation) startPreview(++generation); };
    watchdog = setTimeout(fallback, 14000);
    player = new YT.Player(mount, {width:"100%", height:"100%", videoId:option.id,
      playerVars:{playsinline:1, origin:location.origin},
      events:{
        onReady:e => {
          if (ticket !== generation) return;
          clearTimeout(watchdog);
          update({loading:false, message:"点播放开始 · YouTube"});
          e.target.playVideo();
        },
        onError:fallback,
        onAutoplayBlocked:() => {if (ticket === generation) update({loading:false, message:"请点视频内的播放键"});},
        onStateChange:e => {
          if (ticket !== generation) return;
          update({playing:e.data === 1, loading:e.data === 3, message:e.data === 2 ? "已暂停 · YouTube" : "YouTube · " + track.artist});
          if (e.data === 0) advance(false);
        }
      }
    });
  } catch {
    if (ticket === generation) startPreview(++generation);
  }
}
function advance(manual) {
  if (cursor + 1 < queue.length) { cursor++; start(); }
  else if (manual) toast("已经是最后一首");
  else update({playing:false, loading:false, message:"这组歌曲已播完"});
}
const Native = {
  play:(list, i, context) => { queue = JSON.parse(list); cursor = i; playbackContext = context; start(); },
  resume:context => localStorage.getItem("resume." + context),
  insert:raw => queue.splice(cursor + 1, 0, JSON.parse(raw)),
  choose:(song, version) => localStorage.setItem("version." + key(JSON.parse(song)), version),
  control:action => {
    if (action === "next") return advance(true);
    if (audio && !audio.error) {
      if (audio.paused) audio.play().catch(() => update({message:"浏览器无法播放，点歌名可换版本"}));
      else audio.pause();
    } else if (player?.playVideo) {
      if (state.playing) player.pauseVideo(); else player.playVideo();
    } else if (state.loading) {
      ++generation; resetMedia(); update({loading:false, message:"已暂停"});
    } else start();
  },
  seek:(song, ms) => {
    if (!state.track || key(state.track) !== song || !state.duration) return;
    if (audio) audio.currentTime = ms / 1000;
    else player?.seekTo?.(ms / 1000, true);
  },
  poll:() => {
    if (!state.track) return;
    const duration = audio?.duration || player?.getDuration?.() || 0;
    update({position:1000 * (audio?.currentTime || player?.getCurrentTime?.() || 0), duration:Number.isFinite(duration) ? 1000 * duration : 0});
  }
};
