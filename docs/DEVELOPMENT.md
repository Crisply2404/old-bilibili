# 开发

需要 Node.js 22 以上，不用装任何依赖。

## 目录

| 路径 | 内容 |
| --- | --- |
| `src/core.js` | 纯逻辑：认出首页、从池子里挑视频、年份分页、数字和日期的写法 |
| `src/page.js` | 页面本身：画出页面，接上「换一批」、年份标签和封面加载失败时的占位。脚本和网站共用 |
| `src/userscript.js` | 脚本的入口：停掉 B 站首页，换上这个页面 |
| `src/site/` | 网站的入口（`app.js`）、`index.html`、离线用的 `sw.js`、添加到主屏幕用的 `manifest.webmanifest`、app 图标 |
| `src/style.css`、`src/logo.svg`、`src/favicon.svg` | 页面样式（电脑版和手机版都在里面）、logo、标签页图标 |
| `scripts/build.mjs` | 把 `src/` 和一个池子打包成用户脚本和网站 |
| `scripts/check-home.mjs` | 在真的 B 站首页上检查打包好的脚本 |
| `scripts/check-site.mjs` | 检查打包好的网站，电脑和手机尺寸都看 |
| `scripts/icons.mjs` | 从 `src/site/icon.svg` 画出 app 图标 |
| `scripts/lib/chrome.mjs` | 上面几个脚本共用的无头 Chrome 驱动 |
| `test/` | `src/core.js` 的单元测试 |
| `pool/local/` | 本地池子，不进仓库 |
| `dist/` | 打包结果，不进仓库 |

## 池子

池子是一个 JSON 数组，每个视频：

```json
{
  "bvid": "BV1gx411w77y",
  "aid": 1234567,
  "cid": 1234567,
  "title": "坑爹游戏I wanna be the magnanimity Part1",
  "cover": "https://i0.hdslb.com/bfs/archive/....jpg",
  "duration": 3215,
  "pubdate": 1316217600,
  "year": 2011,
  "owner": { "mid": 1, "name": "逍遥散人", "face": "https://i0.hdslb.com/bfs/face/....jpg" },
  "stat": { "view": 1050000, "danmaku": 7200 },
  "score": 1
}
```

`pubdate` 是 B 站上传时间（秒），`year` 是原片年份（搬运的老片和上传时间不同，不知道就写 `null`），`score` 越高越先出。

构建时读的池子放在 `pool/local/pool.json`，这个文件夹不进仓库。

## 构建和测试

```bash
npm test
```

```bash
npm run build
```

默认读 `pool/local/pool.json`，写出 `dist/old-bilibili.user.js` 和网站 `dist/site/`；用 `--pool`、`--dist` 换路径。网站是一个静态文件夹，放在任何路径下都能用，比如 GitHub 项目页的 `/old-bilibili/`。

```bash
npm run check:home -- --shots /tmp/old-bilibili-shots
```

用一个临时的、未登录的无头 Chrome 打开 B 站首页，像脚本管理器一样在页面脚本之前注入 `dist/old-bilibili.user.js`，检查：页面换成了 old bilibili、视频全部来自池子、封面都加载出来、「换一批」和年份标签能用、没有调用任何 B 站接口、「新版首页」能看一次今天的首页、脚本的 `@match` 覆盖首页最后停在的地址。`--shots` 存截图，`--width` 改窗口宽度。Chrome 不在 macOS 默认位置时，用环境变量 `CHROME` 指定。

```bash
npm run check:site -- --shots /tmp/old-bilibili-shots
```

在本机起一个服务，把 `dist/site/` 放在 `/old-bilibili/` 下，用无头 Chrome 先按电脑、再按手机打开，检查：视频全部来自池子并链到 B 站、封面加载时不带来源、没有调用 B 站接口、「换一批」和年份标签能用、Chrome 认为能安装、断网后还能从存下的副本打开、封面加载不出来时显示占位、手机版不出现横向滚动且字和按钮够大。

改了 `src/site/icon.svg` 以后，用 `npm run icons` 重新画 `src/site/icons/` 里的 PNG。PNG 进仓库，构建时不用浏览器。

## 几个坑

- 停掉页面要在 `document-start` 调 `window.stop()`，然后直接设根元素的 `innerHTML`。一个个建节点放进去，或者用 `document.open()` / `document.write()`，Chrome 都不会画出这个页面。
- 停掉以后的页面不会触发图片的 `loading="lazy"`，封面不能用懒加载。
- B 站的图片服务器会拒绝带着别的网站地址的请求（403），所以封面的 `<img>` 带 `referrerpolicy="no-referrer"`。只对图片这样做；点进 B 站的链接照常带来源。
- 网站的 `sw.js` 带着按文件内容算出的版本号，任何文件一变，它就跟着变。浏览器下次打开时发现它变了，就把新的一整套文件存下来、旧的删掉，所以页面、代码和池子总是一起更新。

## 装脚本到自己的浏览器

1. 在 Chrome 或 Edge 里装篡改猴（Tampermonkey）。新版 Chrome 还要在 `chrome://extensions` 的篡改猴详情页里打开「允许运行用户脚本」。
2. 构建后在本机起一个只给自己用的服务：

   ```bash
   python3 -m http.server 8765 --bind 127.0.0.1 --directory dist
   ```

3. 在浏览器打开 <http://127.0.0.1:8765/old-bilibili.user.js>，篡改猴会弹出安装页，点安装。改了代码重新构建后，再打开一次这个地址更新。

## 在本机看网站

```bash
python3 -m http.server 8766 --bind 127.0.0.1 --directory dist/site
```

电脑打开 <http://127.0.0.1:8766/>。浏览器窗口窄于 980 像素时就是手机版。
