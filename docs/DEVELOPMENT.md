# 开发

需要 Node.js 22 以上，不用装任何依赖。

## 目录

| 路径 | 内容 |
| --- | --- |
| `src/core.js` | 纯逻辑：认出首页、从池子里挑视频、年份分页、数字和日期的写法 |
| `src/main.js` | 在首页运行的部分：停掉 B 站首页，画出自己的页面 |
| `src/style.css`、`src/logo.svg`、`src/favicon.svg` | 页面样式、logo、标签页图标 |
| `scripts/build.mjs` | 把 `src/`（代码、样式、logo）和一个池子打包成一个用户脚本 |
| `scripts/check-home.mjs` | 在真的 B 站首页上检查打包好的脚本 |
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

默认读 `pool/local/pool.json`，写出 `dist/old-bilibili.user.js`；用 `--pool`、`--out` 换路径。

```bash
npm run check:home -- --shots /tmp/old-bilibili-shots
```

用一个临时的、未登录的无头 Chrome 打开 B 站首页，像脚本管理器一样在页面脚本之前注入 `dist/old-bilibili.user.js`，检查：页面换成了 old bilibili、视频全部来自池子、封面都加载出来、「换一批」和年份标签能用、没有调用任何 B 站接口、「新版首页」能看一次今天的首页、脚本的 `@match` 覆盖首页最后停在的地址。`--shots` 存截图，`--width` 改窗口宽度。Chrome 不在 macOS 默认位置时，用环境变量 `CHROME` 指定。

## 几个坑

- 停掉页面要在 `document-start` 调 `window.stop()`，然后直接设根元素的 `innerHTML`。一个个建节点放进去，或者用 `document.open()` / `document.write()`，Chrome 都不会画出这个页面。
- 停掉以后的页面不会触发图片的 `loading="lazy"`，封面不能用懒加载。

## 装到自己的浏览器

1. 在 Chrome 或 Edge 里装篡改猴（Tampermonkey）。新版 Chrome 还要在 `chrome://extensions` 的篡改猴详情页里打开「允许运行用户脚本」。
2. 构建后在本机起一个只给自己用的服务：

   ```bash
   python3 -m http.server 8765 --bind 127.0.0.1 --directory dist
   ```

3. 在浏览器打开 <http://127.0.0.1:8765/old-bilibili.user.js>，篡改猴会弹出安装页，点安装。改了代码重新构建后，再打开一次这个地址更新。
