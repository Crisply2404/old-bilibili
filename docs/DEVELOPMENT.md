# 开发

需要 Node.js 22 以上，不用装任何依赖。

## 目录

| 路径 | 内容 |
| --- | --- |
| `src/core.js` | 纯逻辑：认出首页、从池子里挑视频、分区（B 站的分区编号合成几个大类）和年代、季节、那年今日、标题里的 TAG、强力推荐、数字和日期的写法 |
| `src/page.js` | 页面本身：画出页面，接上「换一批」、分区和年代、TAG、各分区的块、强力推荐轮播、公告、手气不错、侧边栏目链接，以及封面加载失败时的占位。脚本和网站共用 |
| `src/words.js` | 页面上会换的字：公告、「推荐视频」旁的俏皮话、搜索框的提示语。直接改这个文件就行 |
| `src/userscript.js` | 脚本的入口：停掉 B 站首页，换上这个页面 |
| `src/site/` | 网站的入口（`app.js`）、`index.html`、离线用的 `sw.js`、添加到主屏幕用的 `manifest.webmanifest`、app 图标 |
| `android/` | 安卓 app：一个只装着网站的外壳（`MainActivity.java`），点出去的链接交给 B 站 App 或浏览器打开；启动图标 |
| `src/style.css`、`src/logo.svg`、`src/favicon.svg`、`src/tv.svg` | 页面样式（电脑版和手机版都在里面）、logo、标签页图标、右下角的老电视 |
| `scripts/build.mjs` | 把 `src/` 和一个池子打包成用户脚本和网站 |
| `scripts/check-home.mjs` | 在真的 B 站首页上检查打包好的脚本 |
| `scripts/build-android.mjs` | 把 `dist/site/` 打进安卓安装包 |
| `scripts/check-site.mjs` | 检查打包好的网站，电脑和手机尺寸都看 |
| `scripts/icons.mjs` | 从 `src/site/icon.svg` 画出网站和安卓的 app 图标 |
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
  "tid": 17,
  "stat": { "view": 1050000, "danmaku": 7200 },
  "score": 1
}
```

`pubdate` 是 B 站上传时间（秒），`year` 是原片年份（搬运的老片和上传时间不同，不知道就写 `null`），`tid` 是 B 站的分区编号（页面按 `src/core.js` 里的 `ZONES` 合成动画、音乐、游戏这些大类，不认识的算「其他」），`score` 越高越先出。

构建时读的池子放在 `pool/local/pool.json`，这个文件夹不进仓库。公开的池子做好以后会提交进仓库，见 [PLAN.md](PLAN.md)。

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

用一个临时的、未登录的无头 Chrome 打开 B 站首页，像脚本管理器一样在页面脚本之前注入 `dist/old-bilibili.user.js`，检查：页面换成了 old bilibili、视频全部来自池子、封面都加载出来、「换一批」和年份标签能用、没有调用任何 B 站接口、「新版首页」能看一次今天的首页、脚本的 `@match` 覆盖首页最后停在的地址。再打开一个池子里老视频的 B 站播放页，检查：头部换成老的、B 站的播放器还在、右边是池子里的老视频而不是 B 站的推荐、视频放完连播换到下一个老视频；一个不在池子里的视频，页面原样不变。`--shots` 存截图，`--width` 改窗口宽度。Chrome 不在 macOS 默认位置时，用环境变量 `CHROME` 指定。

```bash
npm run check:site -- --shots /tmp/old-bilibili-shots
```

在本机起一个服务，把 `dist/site/` 放在 `/old-bilibili/` 下，用无头 Chrome 先按电脑、再按手机打开，检查：视频全部来自池子并链到 B 站、封面加载时不带来源、没有调用 B 站接口、「换一批」和年份标签能用、头部是当季的样子、年份上的数字、公告、强力推荐轮播、那年今日、TAG、手气不错、侧边栏目链接和老电视都对、Chrome 认为能安装、断网后还能从存下的副本打开、封面加载不出来时显示占位、手机版不出现横向滚动且字和按钮够大；还有播放页：点视频在站内用 B 站的外链播放器放、返回后首页和离开时一样、连播会提示并自己换下一个（拿池子里最短的视频等它放完）、栏目的「连播」只放这个栏目、「看不了？换一个」以后不再出现、手机上播放器占满宽度。B 站播放器在它自己的框里调 B 站接口，这不算；页面本身不能调。

改了 `src/site/icon.svg` 或 `src/favicon.svg` 以后，用 `npm run icons` 重新画 `src/site/icons/` 和 `android/res/` 里的 PNG。PNG 进仓库，构建时不用浏览器。

## 安卓安装包

不用 Gradle，直接调安卓 SDK 的命令行工具，只要一个 JDK 和两个 SDK 包。在 macOS 上：

```bash
brew install openjdk@21
```

```bash
brew install --cask android-commandlinetools
```

```bash
/opt/homebrew/share/android-commandlinetools/cmdline-tools/latest/bin/sdkmanager --sdk_root=/opt/homebrew/share/android-commandlinetools "platforms;android-35" "build-tools;35.0.0"
```

第三步要先同意 Google 的 Android SDK 许可协议（`sdkmanager --licenses`）。装在别处时，用环境变量 `JAVA_HOME`、`ANDROID_HOME` 指过去。

```bash
npm run build
```

```bash
npm run build:android
```

写出 `dist/old-bilibili.apk`。没有设 `ANDROID_KEYSTORE` 时，用 `dist/android-debug.p12` 里的调试密钥签名，只适合自己试；安卓只认同一把密钥签的更新，正式发布要换成一直保存好的发布密钥（`ANDROID_KEYSTORE` 指向密钥库，密码放在 `ANDROID_KEYSTORE_PASS`）。

装到手机上试：手机打开 USB 调试连上电脑，或者在「开发者选项」里打开「无线调试」，用「使用配对码配对设备」配好（`adb pair 手机上显示的IP:端口`，配对码自己输），然后

```bash
adb install -r dist/old-bilibili.apk
```

要看 app 里的页面出了什么事，打一个能调试的版本：

```bash
node scripts/build-android.mjs --debuggable
```

写出 `dist/old-bilibili-debuggable.apk`。装上以后，Chrome 的 `chrome://inspect` 能看到 app 里的页面；也可以 `adb forward tcp:9333 localabstract:webview_devtools_remote_<app 的进程号>`，再用 DevTools 协议连 `localhost:9333`。这个版本不能拿去发布。

## 几个坑

- 停掉页面要在 `document-start` 调 `window.stop()`，然后直接设根元素的 `innerHTML`。一个个建节点放进去，或者用 `document.open()` / `document.write()`，Chrome 都不会画出这个页面。
- 停掉以后的页面不会触发图片的 `loading="lazy"`，封面不能用懒加载。
- B 站的图片服务器会拒绝带着别的网站地址的请求（403），所以封面的 `<img>` 带 `referrerpolicy="no-referrer"`。只对图片这样做；点进 B 站的链接照常带来源。
- 安卓 app 用 `file:///android_asset/site/index.html` 打开网站，`sw.js` 在这里注册不上，也不需要：文件本来就在手机上。
- 从安卓 15 起，app 会画到状态栏和导航栏底下；`MainActivity` 按系统栏的大小给页面留出边距。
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
