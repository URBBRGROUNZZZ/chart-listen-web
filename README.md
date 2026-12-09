# 榜听网页版

Billboard 美国 Hot 100、Spotify 美国日榜、歌手搜索和按经典指数排列的代表作。关注列表、上次播放的歌曲和手选版本保存在当前浏览器。

使用 `python3 -m http.server --directory docs 8080` 本地预览。GitHub Pages 选择 GitHub Actions 发布，推送 main 后自动部署 docs。每日任务读取 Billboard 与 Kworb 的最新完整榜单，并为榜单和热门歌手代表作匹配 B 站投稿。

「搜歌」支持输入歌名及歌手，先显示本地榜单和代表作，再补充在线搜索结果。播放优先选用 B 站音源，默认收起画面，点「播放控件」可以暂停或拖动进度。B 站版本需要手动切到下一首。缺少 B 站匹配时，页面会尝试 YouTube 的完整版本。播放器内可切换其他已匹配来源，Apple Music 试听仅在手动选择时播放。本站仅托管页面和歌曲元数据。
