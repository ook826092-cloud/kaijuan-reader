# 开卷阅读器（暂名）

用 TypeScript 写的电子书阅读器，移动端优先，EPUB / TXT / PDF 都能读，PDF 还能重排成可调字号的正文。

在线预览（手机点开就能看，内置示例书）：https://ook826092-cloud.github.io/kaijuan-reader/

## 是什么

- 书架：阅读中 / 书库 / 搜索三标签，继续阅读焦点、封面网格、阅读进度、最近阅读、删除
- 导入：EPUB、TXT（自动分章、GBK 解码）、PDF（封面、页数、元数据）
- 阅读：分页或滚动、点按与滑动翻页、目录、进度拖动、全书搜索、书签
- 排版：字号、行距、页边距、宋体 / 黑体 / 楷体、白 / 米纸 / 护眼 / 夜间 / 纯黑主题、首行缩进
- PDF 双模式：原版式（翻页、缩放、目录、搜索）与重排模式（抽文本层重组段落，进入同一套排版体系）；扫描版无文本层会明确提示
- 进度持久化：书、封面、进度、书签、设置都存 IndexedDB，关掉重开回到上次那本书那一页

渲染引擎用 [foliate-js](https://github.com/johnfactotum/foliate-js)（MIT），PDF 用 [PDF.js](https://mozilla.github.io/pdf.js/)（Apache-2.0），界面 React + TypeScript + Vite，安卓壳 Capacitor。

## 怎么跑

```bash
npm install
npm run dev      # 本地开发
npm run build    # 类型检查 + 构建到 dist/
npm test         # 单元测试
node scripts/e2e.mjs <epub路径> <pdf路径>   # 端到端实测（需先 build，本机有 Chromium）
```

## 安卓打包

本机装有 Android SDK 时：

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

没有 SDK 也可以走 GitHub Actions：推送后 workflow 自动构建 web、跑测试，并编译 debug APK 作为 artifact 上传；release 签名包走手动 workflow（签名密钥经 Actions secrets 注入，不进仓库）。

## 已知限制

- v0.2.0，名字「开卷」是暂名；更新见 CHANGELOG.md
- PDF 重排靠文本层启发式，复杂双栏、公式、表格会乱；扫描版无文本层不能重排（OCR 在后续计划）
- 听书、云同步、批注高亮还没做
- 书只存在本机 IndexedDB，卸载应用或清数据会丢书

## 许可证

MIT，见 LICENSE。
