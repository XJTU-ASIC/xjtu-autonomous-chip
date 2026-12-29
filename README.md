# 自主系统与智能芯片研究团队主页

西安交通大学人工智能学院“自主系统与智能芯片”研究团队主页，以具身智能算法为核心，介绍双臂操作、视觉语言导航与移动导航方向的研究。

公开主页：<https://xjtu-asic.github.io/xjtu-autonomous-chip/>

## GitHub Pages 发布

仓库已包含 `.github/workflows/deploy-pages.yml`。将本项目推送到 GitHub 仓库的 `main` 分支后：

1. 打开仓库 **Settings → Pages**。
2. 在 **Build and deployment** 中将 Source 设为 **GitHub Actions**。
3. 等待 `Deploy GitHub Pages` 工作流完成，即可访问公开页面。

GitHub Pages 使用 `docs/` 目录内的纯静态版本；站点无需后端或密钥（访问量由第三方服务统计）。

## 页面结构

- `docs/index.html`：全部文字内容，论文和新闻各是一个列表，新增时复制一条并改内容即可。
- `docs/styles.css`：样式，颜色集中在文件开头。
- `docs/field.js`：首屏动态背景。双臂移动机器人在未知平面图中扫描建图、规划路线并搬运料箱，仅为示意仿真；页面提供暂停按钮，系统开启“减少动态效果”时显示静态画面。
- `docs/scenes.js`：“研究方向”里的三幅示意动画，只在滚动到可见时运行，并跟随首屏的暂停按钮。
- `docs/robot.js`：机器人的画法，首屏背景和三幅示意动画共用。
- `docs/people/`：“加入我们”里两位老师的照片（320×400）。
- `docs/visits.js`：页脚的访问量与访客数，由第三方服务 [Vercount](https://github.com/EvanNotFound/vercount) 累计，只在正式网址上计数。
- `docs/cover.png`：分享链接时显示的封面图。

## 搜索引擎收录

- 页面已设置唯一规范网址（canonical）、允许索引的 robots 指令和研究机构结构化数据。
- 站点地图位于 <https://xjtu-asic.github.io/xjtu-autonomous-chip/sitemap.xml>。
- 部署后可在 Google Search Console、必应 Webmaster Tools 与百度搜索资源平台提交站点地图并请求抓取；平台所有权验证码需由仓库管理员取得后再添加。

## 内容来源

- 团队研究方向与成果：西安交通大学教师主页公开信息。
- 论文：标题与作者以 arXiv、会议或期刊页面为准，另见 [Google Scholar 资料页](https://scholar.google.com.hk/citations?user=GNCSg4gAAAAJ&hl=zh-CN&sortby=pubdate)。
- 产线验证：中国日报网报道与[西智毅行官网](https://www.wisdomstride.net/industry.html)公开信息。
- 当前列表更新时间：2026-12-29。

## 本地预览

直接在浏览器中打开 `docs/index.html`，或用任意静态文件服务器托管 `docs/` 目录。
