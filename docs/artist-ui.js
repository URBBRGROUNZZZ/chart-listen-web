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
  searchRows = localMatches(term);
  searchLoading = true;
  render();
  try {
    const remote = await api("findNames", term);
    if (ticket !== searchToken) return;
    for (const r of remote) {
      const q = normName(term),
        n = normName(r.artistName);
      if (
        !(
          n.includes(q) ||
          q.includes(n) ||
          editDistance(q, n) <= Math.max(2, Math.floor(q.length / 4))
        )
      )
        continue;
      const known = {
        320569549: "Justin Bieber",
        159260351: "Taylor Swift",
        262836961: "Adele",
        479756766: "The Weeknd",
        278873078: "Bruno Mars",
        54924203: "周杰伦",
      };
      if (
        searchRows.some(
          (s) => s.id === r.artistId || s.name === known[r.artistId],
        )
      )
        continue;
      searchRows.push({
        name: r.artistName,
        id: r.artistId,
        note: r.primaryGenreName || "Apple Music",
      });
    }
  } catch (e) {
    if (ticket === searchToken) searchError = true;
  }
  if (ticket === searchToken) {
    searchLoading = false;
    if (tab === "artists" && !artist) render();
  }
}
function renderSearchResults() {
  if (!searchText) return;
  page.append(node("h2", "搜索结果"));
  for (const r of searchRows) {
    const b = button("", () => openArtist(r.name, r.id || 0), "result");
    b.append(node("span", r.name), node("small", r.note || "Hot 100 历史榜单"));
    page.append(b);
  }
  if (!searchRows.length || searchLoading) {
    page.append(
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
  return id ? await api("byId", id) : await api("artist", name);
}
