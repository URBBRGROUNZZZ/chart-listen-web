let historyByArtist = {},
  indexDate = "",
  nameIndex = [],
  searchText = "",
  searchRows = [],
  searchLoading = false,
  searchError = false,
  searchToken = 0,
  selectedId = 0;
const normName = (s) => s.toLowerCase().replace(/[\s.,'’_-]/g, "");
function editDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row[j] = Math.min(
        previous[j] + 1,
        row[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    previous = row;
  }
  return previous[b.length];
}
function localMatches(term) {
  const q = normName(term);
  if (!q) return [];
  const found = [];
  for (const item of nameIndex) {
    const n = item.norm;
    if (item.name === "周杰伦" && ["jaychou", "周杰倫", "周董"].includes(q)) {
      found.push({ ...item, distance: 0 });
      continue;
    }
    let distance = n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 10;
    if (
      distance === 10 &&
      q.length >= 4 &&
      Math.abs(q.length - n.length) <= 2 &&
      editDistance(q, n) <= 2
    )
      distance = 3;
    if (distance < 10) found.push({ ...item, distance });
  }
  return found
    .sort(
      (a, b) =>
        a.distance - b.distance ||
        b.count - a.count ||
        a.name.localeCompare(b.name),
    )
    .slice(0, 12);
}
async function searchArtists(term) {
  const ticket = ++searchToken;
  searchText = term;
  searchError = false;
  const local = localMatches(term);
  const q = normName(term);
  if (q && "skaiisyourgod".startsWith(q)) local.unshift({name:"SKAI ISYOURGOD", id:1663437158, note:"Hip-Hop/Rap", distance:1});
  searchRows = local;
  searchLoading = true;
  drawArtistResults();
  try {
    const remote = await api("findNames", term);
    if (ticket !== searchToken) return;
    const merged = [...local];
    remote.forEach((r, index) => {
      const n = normName(r.artistName);
      const distance = n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3;
      if (distance === 3 && !q.includes(n) && editDistance(q,n) > Math.max(2, Math.floor(q.length / 4))) return;
      const existing = merged.find(s => s.id === r.artistId || (!s.id && normName(s.name) === n));
      if (existing) {
        existing.remoteRank ??= index;
      } else merged.push({name:r.artistName, id:r.artistId, note:r.primaryGenreName || "Apple Music", distance, remoteRank:index});
    });
    searchRows = merged.sort((a,b) => {
      const group = r => r.distance <= 1 ? 0 : r.distance;
      return group(a) - group(b) || (a.remoteRank ?? Infinity) - (b.remoteRank ?? Infinity) || a.distance - b.distance;
    });
  } catch (e) {
    if (ticket === searchToken) searchError = true;
  }
  if (ticket === searchToken) {
    searchLoading = false;
    drawArtistResults();
  }
}
function drawArtistResults() {
  const results = el("artist-results");
  if (!results || !searchText) return;
  results.replaceChildren(node("h2", "歌手"));
  for (const r of searchRows.slice(0,5)) {
    const b = button("", () => openArtist(r.name, r.id || 0), "result");
    b.append(node("span", r.name), node("small", r.note || "Hot 100 历史榜单"));
    results.append(b);
  }
  if (!searchRows.length || searchLoading) {
    results.append(
      node(
        "p",
        searchLoading
          ? "正在查找歌手…"
          : searchError
            ? "联网搜索暂不可用，可修改名字重试。"
            : "没有找到歌手，试试姓氏或英文名。",
        "empty",
      ),
    );
  }
}
async function representativeTracks(name, id) {
  const k = Object.prototype.hasOwnProperty.call(historyByArtist, name)
    ? name
    : Object.keys(historyByArtist).find((n) => normName(n) === normName(name));
  if (!id && k)
    return historyByArtist[k].map(
      ([title, score, peak, weeks, top10, year]) => ({
        title,
        artist: k,
        score,
        peak,
        weeks,
        top10,
        year,
      }),
    );
  if (!id && ["周杰伦", "周杰倫", "Jay Chou"].includes(name))
    return (await api("jay")).map(([title, streams]) => ({
      title,
      artist: "周杰伦",
      streams,
    }));
  if (id) {
    try {
      const rows = await api("byId", id);
      if (rows.length) return rows;
    } catch (error) {
      if (!(await asset("artists"))[name]) throw error;
    }
  }
  return api("artist", name);
}
