"use strict";
if (!Element.prototype.replaceChildren) {
  Element.prototype.replaceChildren = function (...children) {
    this.textContent = "";
    this.append(...children);
  };
}
const el = (id) => document.getElementById(id);
const page = el("page"),
  sheet = el("sheetBody");
let chart = localStorage.chart || "bb",
  mode = Number(localStorage.mode || 0),
  tab = "chart";
let artist = "",
  tracks = [],
  chartData = {},
  viewId = 0,
  overlayId = 0,
  current = {},
  serial = 0;
const pending = new Map(),
  refreshing = new Set(),
  failures = {},
  followed = new Set(JSON.parse(localStorage.followed || "[]"));
const defaults = [
  "Justin Bieber",
  "Taylor Swift",
  "Adele",
  "The Weeknd",
  "Bruno Mars",
  "周杰伦",
  "Michael Jackson",
  "Rihanna",
  "Lady Gaga",
  "Beyoncé",
  "Ed Sheeran",
  "Ariana Grande",
  "Dua Lipa",
  "Billie Eilish",
  "Coldplay",
  "Maroon 5",
  "Eminem",
  "Drake",
  "Kendrick Lamar",
  "Lana Del Rey",
  "SZA",
  "Sabrina Carpenter",
  "Olivia Rodrigo",
  "Harry Styles",
  "Britney Spears",
  "Whitney Houston",
  "Mariah Carey",
  "Queen",
  "Madonna",
  "Elton John"
];
function api(method, ...args) {
  return methods[method](...args);
}
function reply(id, result, error) {
  const p = pending.get(id);
  if (!p) return;
  pending.delete(id);
  if (error) p.reject(Error(error));
  else p.resolve(JSON.parse(result));
}
function node(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function button(text, fn, cls) {
  const b = node("button", text, cls);
  b.onclick = fn;
  return b;
}
function key(s) {
  return s.artist + " / " + s.title;
}
function ctx() {
  if (tab === "artists" && !artist) return "songs:" + songQuery;
  return tab === "chart" ? chart + ":" + mode : "artist:" + artist;
}
function detailArtist(name) {
  return name.split(/ featuring | feat\. | with /i)[0];
}
function showTab(to) {
  clearTimeout(searchTimer);
  tab = to;
  artist = "";
  ++viewId;
  window.scrollTo(0, 0);
  render();
}
function goBack() {
  if (!el("backdrop").hidden) {
    closeSheet();
    return true;
  }
  if (artist) {
    showTab("artists");
    return true;
  }
  if (tab === "artists") {
    showTab("chart");
    return true;
  }
  return false;
}
function closeSheet() {
  ++overlayId;
  el("backdrop").hidden = true;
}
function openSheet() {
  sheet.replaceChildren();
  el("backdrop").hidden = false;
  return ++overlayId;
}
function render() {
  el("charts").className = tab === "chart" ? "on" : "";
  el("artists").className = tab === "artists" ? "on" : "";
  el("refresh").hidden = tab !== "chart";
  page.replaceChildren();
  if (tab === "chart") renderChart();
  else if (artist) renderArtistDetail();
  else renderArtists();
}
function playAt(index, list = tracks, context = ctx()) {
  if (list[index]) Native.play(JSON.stringify(list), index, context);
}
let songQuery = "", songDraft = "", songResults = [], songStatus = "", songTicket = 0;
function drawSongResults() {
  const results = el("song-results");
  if (!results) return;
  results.replaceChildren();
  tracks = songResults;
  if (!songQuery) return;
  results.append(node("h2", "歌曲"));
  if (songStatus) results.append(node("p", songStatus, "sub"));
  if (!tracks.length && !songStatus) results.append(node("p", "没有找到歌曲，试试其他歌名。", "empty"));
  rows(tracks, results);
}
async function searchSongs(term) {
  const ticket = ++songTicket;
  songQuery = term;
  songResults = [];
  songStatus = term ? "正在搜索…" : "";
  drawSongResults();
  if (!term) return;
  const seen = new Set();
  function add(song) {
    const id = compact(song.title) + "/" + compact(song.artist);
    if (!seen.has(id) && songResults.length < 80) {
      seen.add(id);
      songResults.push(song);
    }
  }
  const tokens = term.split(/\s+/).map(compact).filter(Boolean);
  const matches = [];
  function match(song) {
    const title = compact(song.title);
    const label = title + " " + compact(song.artist);
    if (tokens.length && tokens.every(t => label.includes(t))) {
      matches.push({song, rank:title === compact(term) ? 0 : title.startsWith(tokens[0]) ? 1 : 2});
    }
  }
  try {
    const [catalog, jay] = await Promise.all([asset("classics"), asset("jay")]);
    if (ticket !== songTicket) return;
    for (const chart of Object.values(chartData)) chart.songs.forEach(match);
    for (const [artist, titles] of Object.entries(catalog.artists)) {
      for (const [title] of titles) match({artist, title});
    }
    for (const [title] of jay) match({artist:"周杰伦", title});
    matches.sort((a,b) => a.rank - b.rank).forEach(({song}) => add(song));
    drawSongResults();
  } catch { /* Online catalogue is queried independently of the bundled data. */ }
  if (ticket !== songTicket) return;
  try {
    const remote = await apple("search", {entity:"song", limit:35, term});
    if (ticket !== songTicket) return;
    songRows(remote).forEach(add);
    songStatus = "";
  } catch {
    if (ticket !== songTicket) return;
    songStatus = songResults.length ? "" : "本地曲库无匹配，在线曲库暂不可用。";
  }
  drawSongResults();
}
function rows(list, container = page) {
  list.forEach((s, i) => {
    const row = node("div", null, "row"),
      info = node("div", null, "info");
    row.append(node("span", String(s.rank || i + 1), "num"));
    info.append(
      button(s.title, () => playAt(i, list, ctx()), "title"),
      button(s.artist, () => openArtist(detailArtist(s.artist)), "artist"),
    );
    row.append(info);
    if (s.fresh || s.delta > 0)
      row.append(node("span", s.fresh ? "新" : "↑" + s.delta, "delta"));
    if (s.score != null) row.append(node("small", s.score + " 分", "score"));
    const more = button("•••", () => trackMenu(s, list, i, ctx()), "more");
    more.setAttribute("aria-label", s.title + " 的更多操作");
    row.append(more);
    container.append(row);
  });
}
function renderChart() {
  const tabs = node("div", null, "tabs");
  page.append(tabs);
  for (const [id, name] of [
    ["bb", "Billboard"],
    ["sp", "Spotify"],
  ])
    tabs.append(
      button(
        name,
        () => {
          chart = id;
          localStorage.chart = id;
          render();
          refresh(false);
        },
        chart === id ? "sel" : "",
      ),
    );
  const d = chartData[chart];
  if (!d) {
    page.append(node("p", "正在读取榜单…", "empty"));
    return;
  }
  tracks = d.songs.filter(
    (s) => mode === 0 || (mode === 1 ? s.fresh : s.delta > 0),
  );
  if (mode === 2) tracks.sort((a, b) => b.delta - a.delta || a.rank - b.rank);
  const hero = node("section", null, "hero " + chart),
    source = chart === "bb" ? "Billboard 美国周榜" : "Spotify 美国日榜";
  hero.append(
    node("p", source),
    node("h1", chart === "bb" ? "HOT 100" : "DAILY 200"),
    node("p", d.date + "  ·  " + d.songs.length + " 首"),
  );
  const start = button("播放这组", () => playAt(0), "play");
  start.disabled = !tracks.length;
  hero.append(start);
  const last = Native.resume(ctx()),
    resume = tracks.findIndex((s) => key(s) === last);
  if (resume >= 0) hero.append(button("接着听", () => playAt(resume), "pill"));
  page.append(hero);
  const line = node("div", null, "line");
  line.append(node("h2", "听榜"), node("small", tracks.length + " 首"));
  page.append(line);
  const modes = node("div", null, "modes");
  ["顺着播", "新上榜", "蹿升"].forEach((s, i) =>
    modes.append(
      button(
        s,
        () => {
          mode = i;
          localStorage.mode = i;
          render();
        },
        i === mode ? "sel" : "",
      ),
    ),
  );
  page.append(modes);
  if (failures[chart])
    page.append(
      node("p", "刷新失败，显示已保存的 " + d.date + " 榜单。", "notice"),
    );
  if (!tracks.length)
    page.append(
      node(
        "p",
        mode === 1 ? "本期没有首次上榜的歌曲。" : "本期没有排名上升的歌曲。",
        "empty",
      ),
    );
  rows(tracks);
  page.append(
    node(
      "p",
      chart === "bb"
        ? "排名来源 · Billboard Hot 100"
        : "排名来源 · Kworb 整理的 Spotify 美区日榜",
      "source",
    ),
  );
  el("refresh").textContent = refreshing.has(chart) ? "更新中…" : "↻ 刷新";
}
const checked = {};
async function refresh(force) {
  const id = chart;
  if (
    refreshing.has(id) ||
    (!force && Date.now() - (checked[id] || 0) < 900000)
  )
    return;
  refreshing.add(id);
  if (tab === "chart") el("refresh").textContent = "更新中…";
  try {
    chartData[id] = await api("refresh", id);
    checked[id] = Date.now();
    failures[id] = false;
  } catch (e) {
    failures[id] = true;
  } finally {
    refreshing.delete(id);
    if (tab === "chart" && chart === id) render();
  }
}
function renderArtists() {
  page.append(node("h1", "搜索"));
  const form = node("form", null, "artistSearch"), input = node("input");
  input.type = "search";
  input.enterKeyHint = "search";
  input.placeholder = "搜索歌手或歌曲";
  input.setAttribute("aria-label", input.placeholder);
  input.value = songDraft;
  form.setAttribute("role","search");
  form.append(input, button("搜索", () => {}, "pill"));
  const body = node("div");
  body.id = "discovery";
  page.append(form, body);
  const search = () => {
    const term = input.value.trim();
    songDraft = input.value;
    clearTimeout(searchTimer);
    if (!term) {
      ++searchToken;
      ++songTicket;
      searchText = songQuery = "";
      searchRows = songResults = [];
      showRecommendations(body);
      return;
    }
    searchText = term;
    searchSections(body);
    searchArtists(term);
    searchSongs(term);
  };
  input.oninput = event => {
    clearTimeout(searchTimer);
    ++searchToken;
    ++songTicket;
    songDraft = input.value;
    if (!songDraft.trim()) search();
    else if (!event.isComposing) searchTimer = setTimeout(search, 300);
  };
  input.oncompositionend = () => { clearTimeout(searchTimer); searchTimer = setTimeout(search, 300); };
  form.onsubmit = e => { e.preventDefault(); input.blur(); search(); };
  if (searchText && songDraft.trim()) {
    searchSections(body);
    drawArtistResults();
    drawSongResults();
  } else showRecommendations(body);
}
let searchTimer;
function searchSections(body) {
  const artists = node("section"), songs = node("section");
  artists.id = "artist-results";
  songs.id = "song-results";
  body.replaceChildren(artists,songs);
}
function showRecommendations(body) {
  body.replaceChildren();
  if (followed.size) artistChips(body, "已关注", [...followed]);
  artistChips(body, "热门歌手", defaults);
}
const artistOrder = new Intl.Collator("zh-CN-u-co-pinyin", {sensitivity:"base"});
function artistChips(body, title, names) {
  body.append(node("h2", title));
  const group = node("div", null, "artistGrid");
  [...names].sort(artistOrder.compare).forEach(name => group.append(button(name, () => openArtist(name))));
  body.append(group);
}
let artistLoading = false,
  artistError = false;
async function openArtist(name, idNumber = 0) {
  clearTimeout(searchTimer);
  selectedId = idNumber;
  tab = "artists";
  artist = name;
  tracks = [];
  artistLoading = true;
  artistError = false;
  const id = ++viewId;
  window.scrollTo(0, 0);
  render();
  try {
    const songs = await representativeTracks(name, idNumber);
    if (id === viewId) tracks = songs;
  } catch (e) {
    if (id === viewId) artistError = true;
  }
  if (id === viewId) {
    artistLoading = false;
    render();
  }
}
function renderArtistDetail() {
  const head = node("div", null, "artisthead");
  head.append(
    button("‹ 搜索", () => showTab("artists")),
    node("h1", artist),
  );
  head.append(
    button(
      followed.has(artist) ? "已关注" : "＋ 关注",
      () => {
        followed.has(artist) ? followed.delete(artist) : followed.add(artist);
        localStorage.followed = JSON.stringify([...followed]);
        render();
      },
      "pill",
    ),
  );
  const play = button("播放代表作", () => playAt(0), "pill primary");
  play.disabled = !tracks.length;
  head.append(play);
  page.append(head);
  const heading = node("div", null, "line");
  heading.append(
    node(
      "h2",
      tracks[0] && tracks[0].score != null
        ? "经典代表作"
        : tracks[0] && tracks[0].streams
          ? "累计播放排行"
          : "曲目",
    ),
  );
  if (tracks[0] && tracks[0].score != null)
    heading.append(button("经典指数 ⓘ", explainScore, "muted"));
  page.append(heading);
  if (artistLoading) page.append(node("p", "正在读取曲目…", "empty"));
  else if (!tracks.length)
    page.append(
      button(
        artistError ? "暂未找到曲目，点此重试" : "没有找到曲目",
        () => openArtist(artist, selectedId),
        "empty",
      ),
    );
  rows(tracks);
}
function explainScore() {
  openSheet();
  sheet.append(
    node("h2", "经典指数"),
    node("p", "满分 100 分，按歌手自己的曲目排序。", "sub"),
  );
  for (const line of [
    "最高排名 · 30 分",
    "#1 得 30 分，第 100 名得 0.3 分。",
    "在榜时长 · 30 分",
    "累计 52 周满分。",
    "前十表现 · 25 分",
    "累计 20 周进入前十满分。",
    "时间沉淀 · 15 分",
    "按首次上榜年份，满 10 年得满分。",
  ])
    sheet.append(node("p", line, "sub"));
  sheet.append(
    node(
      "p",
      "数据来源 · 美国 Billboard Hot 100 历史周榜，截至 " + indexDate,
      "source",
    ),
  );
}
function toast(text) {
  const e = el("feedback");
  e.textContent = text;
  e.hidden = false;
  clearTimeout(e.timer);
  e.timer = setTimeout(() => (e.hidden = true), 1800);
}
function trackMenu(s, list, i, context) {
  openSheet();
  sheet.append(node("h2", s.title), node("p", s.artist, "muted"));
  if (s.score != null)
    sheet.append(
      node(
        "p",
        s.score +
          " 分 · " +
          s.year +
          " 年首登榜 · 最高第 " +
          s.peak +
          " 名 · 在榜 " +
          s.weeks +
          " 周",
        "sub",
      ),
    );
  if (s.streams)
    sheet.append(
      node(
        "p",
        "Spotify 累计播放 " + s.streams.toLocaleString() + " 次 · 来源 Kworb",
        "sub",
      ),
    );
  sheet.append(
    button(
      "立即播放",
      () => {
        closeSheet();
        playAt(i, list, context);
      },
      "choice",
    ),
    button(
      "＋　下一首播放",
      () => {
        closeSheet();
        if (current.track && current.track.title) {
          Native.insert(JSON.stringify(s));
          toast("已加入下一首");
        } else playAt(i, list, context);
      },
      "choice",
    ),
    button("♫　选择播放版本", () => versions(s, list, i, context), "choice"),
    button(
      "◎　查看歌手",
      () => {
        closeSheet();
        openArtist(detailArtist(s.artist));
      },
      "choice",
    ),
  );
}
async function versions(s, list, i, context) {
  const id = openSheet();
  sheet.append(node("h2", "选择播放版本"), node("p", key(s), "muted"));
  const searchLink = node("a", "在 B 站搜索这首歌 ↗", "choice");
  searchLink.href = "https://search.bilibili.com/all?keyword=" + encodeURIComponent(s.artist + " " + s.title);
  searchLink.target = "_blank";
  searchLink.rel = "noopener noreferrer";
  const bv = node("input");
  bv.placeholder = "粘贴 B 站视频链接或 BV 号";
  bv.setAttribute("aria-label", bv.placeholder);
  sheet.append(searchLink, bv, button("使用这个 B 站版本", () => {
    const id = bv.value.match(/BV[A-Za-z0-9]{10}(?![A-Za-z0-9])/);
    if (!id) return toast("请输入有效的 BV 号或视频链接");
    Native.choose(JSON.stringify(s), JSON.stringify({type:"bili", id:id[0], label:"B 站播放器"}));
    closeSheet();
    playAt(i, list, context);
  }, "choice"), node("p", "正在查找播放版本…", "empty"));
  try {
    const matches = await api("versions", JSON.stringify(s));
    if (id !== overlayId) return;
    sheet.lastChild.remove();
    matches.forEach((v) =>
      sheet.append(
        button(
          v.label,
          () => {
            Native.choose(JSON.stringify(s), JSON.stringify(v));
            closeSheet();
            playAt(i, list, context);
          },
          "choice",
        ),
      ),
    );
    if (!matches.length) sheet.append(node("p", "暂无候选版本。", "empty"));
  } catch (e) {
    if (id === overlayId)
      sheet.lastChild.textContent = "搜索失败，请稍后重试。";
  }
}
let lastStatus = "";
const time = (ms) =>
  Math.floor(ms / 60000) +
  ":" +
  String(Math.floor(ms / 1000) % 60).padStart(2, "0");
function statusUpdate(s) {
  const stamp = JSON.stringify([
    s.track,
    s.message,
    s.version,
    s.playing,
    s.loading,
    Math.floor((s.position || 0) / 1000),
    s.duration,
  ]);
  if (stamp === lastStatus) return;
  lastStatus = stamp;
  current = s;
  const t = s.track;
  el("mini").hidden = !t || !t.title;
  if (el("mini").hidden) return;
  const seek = el("seek");
  seek.disabled = !(s.duration > 0);
  if (!dragKey) {
    seek.max = s.duration || 1;
    seek.value = s.position || 0;
    paintProgress();
  }
  el("duration").textContent = time(s.duration || 0);
  el("now").replaceChildren(
    document.createTextNode(t.title),
    node(
      "small",
      s.message ||
        t.artist + " · " + time(s.position) + " / " + time(s.duration),
    ),
  );
  const pause = s.playing || s.loading;
  el("toggle").classList.toggle("pause", pause);
  el("toggle").setAttribute("aria-label", pause ? "暂停" : "播放");
}
let dragKey = "";
const seek = el("seek");
seek.onpointerdown = () => {
  dragKey = current.track ? key(current.track) : "";
};
function paintProgress() {
  const percent = 100 * Number(seek.value) / Math.max(1, Number(seek.max));
  seek.style.setProperty("--played", percent + "%");
  el("position").textContent = time(Number(seek.value));
}
seek.oninput = paintProgress;
seek.onchange = () => {
  if (current.track)
    Native.seek(dragKey || key(current.track), Number(seek.value));
  dragKey = "";
};
seek.onpointerup = () => setTimeout(() => (dragKey = ""), 0);
seek.onpointercancel = () => (dragKey = "");
el("now").onclick = () => {
  const s = current.track;
  openSheet();
  sheet.append(
    node("h2", s.title),
    node("p", current.version || s.artist, "sub"),
  );
  if (current.link) {
    const link = node("a", "在 Apple Music 听完整歌曲 ↗", "choice");
    link.href = current.link;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    sheet.append(link);
  }
  sheet.append(
    button(
      "选择播放版本",
      () => {
        versions(s, queue, cursor, playbackContext);
      },
      "choice",
    ),
  );
};
el("toggle").onclick = () => Native.control("toggle");
el("next").onclick = () => Native.control("next");
el("close").onclick = closeSheet;
el("backdrop").onclick = (e) => {
  if (e.target === el("backdrop")) closeSheet();
};
el("refresh").onclick = () => refresh(true);
el("charts").onclick = () => showTab("chart");
el("artists").onclick = () => showTab("artists");
(async () => {
  for (const id of ["bb", "sp"]) chartData[id] = await api("cached", id);
  render();
  refresh(false);
  const catalog = await api("catalog");
  historyByArtist = catalog.artists;
  indexDate = catalog.through;
  nameIndex = Object.keys(historyByArtist).map((name) => ({
    name,
    norm: normName(name),
    count: historyByArtist[name].length,
  }));
  nameIndex.push({
    name: "周杰伦",
    norm: "周杰伦",
    count: 40,
    note: "Spotify 累计播放",
  });
  Native.poll();
  setInterval(() => Native.poll(), 700);
})().catch(() => {
  page.replaceChildren(node("p", "页面数据加载失败。请检查网络后重新加载。", "notice"), button("重新加载", () => location.reload(), "pill"));
});
