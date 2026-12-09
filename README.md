# 榜听网页版

Billboard 美国 Hot 100、Spotify 美国日榜、歌手搜索和按经典指数排列的代表作。关注列表、上次播放的歌曲和手选版本保存在当前浏览器。

使用 `python3 -m http.server --directory docs 8080` 本地预览。GitHub Pages 选择 GitHub Actions 发布，推送 main 后自动部署 docs。每日任务读取 Billboard 与 Kworb 的最新完整榜单，保留上次成功的快照，并为榜单和热门歌手代表作匹配 YouTube 官方频道视频。

播放使用 YouTube 官方嵌入播放器。视频缺失或受限时尝试 Apple Music 试听，取决于网络及曲库。也可以从曲目菜单指定 B 站 BV 号。B 站版本使用内嵌控件，需要手动切到下一首。本站仅托管页面和歌曲元数据。
