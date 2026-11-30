// The words on the page that are meant to change, kept here so they are easy
// to edit: the notices in the bar under the section tabs, the lines beside
// 推荐视频 (a new one with every batch), and the hints in the search box.
// Each list needs at least one entry.

/**
 * Bilibili's own notices, word for word, from the notice bar of its
 * homepage in 2010–2011 as the Wayback Machine kept it, oldest first; `url`
 * is the archived copy of the page each one linked to, or of the homepage
 * it was on when that page was not kept. Later homepages in the archive
 * still carry these, or load their notices after the page opens and so
 * have none. The bar starts on the one closest to today in the year and
 * goes on in time.
 */
export const NOTICES = [
  { date: '2010-11-23', text: '【公告：更新屏蔽单个用户的功能与相关封禁新规则&其他更改详细说明】', url: 'https://web.archive.org/web/20101129012911/http://bilibili.us:80/announcement/index_21.html' },
  { date: '2010-11-25', text: '【公告：队形的新规则以及相关处理办法】', url: 'https://web.archive.org/web/20101129012916/http://bilibili.us:80/announcement/index_22.html' },
  { date: '2010-11-30', text: '【更新：发送弹幕失败提示&发送弹幕间隔设定！安全性更改详细说明】', url: 'https://web.archive.org/web/20101204044423/http://bilibili.us:80/announcement/index_23.html' },
  { date: '2010-12-03', text: '【★★注意：正常登陆提示账号不存在的用户清理缓存CTRL+F5登陆页面！！代码已更改旧的登陆页面存在BUG★★】', url: 'https://web.archive.org/web/20101201201330/http://bilibili.us:80/login.php' },
  { date: '2010-12-03', text: '【更新：弹幕播放器管理与新增显示功能和通知~详细说明】', url: 'https://web.archive.org/web/20101204223856/http://bilibili.us:80/announcement/index_24.html' },
  { date: '2010-12-10', text: '【公告：BILIBILI冬（BETA4）上线,新增功能与修改详细请看】', url: 'https://web.archive.org/web/20110119075001/http://bilibili.us:80/announcement/index_25.html' },
  { date: '2010-12-12', text: '【公告：安全问题更新&举报相关机制更改！】', url: 'https://web.archive.org/web/20110104100121/http://bilibili.us:80/announcement/index_27.html' },
  { date: '2011-01-04', text: '【公告：团队新站「协作乡」BETA版元旦正式上线】', url: 'https://web.archive.org/web/20110104100326/http://bilibili.us/' },
  { date: '2011-01-04', text: '【公告：BiliBili2011拜年祭招募开始】', url: 'https://web.archive.org/web/20110104100326/http://bilibili.us/' },
  { date: '2011-01-09', text: '【公告：YKHD可以得到正确识别&全屏后鼠标会自动消失。】', url: 'https://web.archive.org/web/20110201185350/http://bilibili.us/' },
  { date: '2011-01-24', text: '【公告：BiliBili上线一周年啦~\\(≧▽≦)/~开放注册一天并增加「周年」标识！】', url: 'https://web.archive.org/web/20110201185350/http://bilibili.us/' },
  { date: '2011-02-05', text: '【公告：更新 播放器字体设置 , up主弹幕过滤(beta) , 是否允许游客弹幕(beta)！】', url: 'https://web.archive.org/web/20110316011803/http://www.bilibili.us:80/announcement/index_31.html' },
  { date: '2011-02-12', text: '【公告：BILI娘虚拟形象性格官方部分文字设定公开~】', url: 'https://web.archive.org/web/20110221121528/http://bilibili.us:80/video/av8219/' },
  { date: '2011-02-24', text: '【公告：播放器新功能搭载~与其他部分功能增加与修正】', url: 'https://web.archive.org/web/20110228043320/http://bilibili.us:80/announcement/index_32.html' },
  { date: '2011-03-05', text: '【公告：搜索模式更新增加缩略图&动态预览与部分问题修正】', url: 'https://web.archive.org/web/20110311105745/http://www.bilibili.us:80/announcement/index_33.html' },
  { date: '2011-04-01', text: '【公告：预定4月2日开放注册一日！】', url: 'https://web.archive.org/web/20110403050621/http://bilibili.us/' },
  { date: '2011-05-02', text: '【公告：Bilibili BETA5相关大更新详细请看】', url: 'https://web.archive.org/web/20110604031923/http://www.bilibili.us/announcement/index_34.html' },
  { date: '2011-06-07', text: '【公告：bilibili注册激活相关问题说明】', url: 'https://web.archive.org/web/20110628015048/http://www.bilibili.tv/' },
  { date: '2011-06-26', text: '【公告：开放注册一天! 欢迎访问新域名:www.bilibili.tv】', url: 'https://web.archive.org/web/20110628015048/http://www.bilibili.tv/' },
  { date: '2011-07-01', text: '【公告：积分宣传相关制度调整修改】', url: 'https://web.archive.org/web/20110703060458/http://www.bilibili.tv:80/announcement/index_36.html' },
  { date: '2011-07-03', text: '【公告：Drawyoo开放啦~欢迎访问www.drawyoo.com】', url: 'https://web.archive.org/web/20110808082708/http://www.bilibili.tv:80/announcement/index_37.html' },
  { date: '2011-07-09', text: '【公告：更新：增加「宽屏模式」&「窗口全屏」】', url: 'https://web.archive.org/web/20110812021016/http://www.bilibili.tv:80/announcement/index_38.html' },
  { date: '2011-07-26', text: '【公告：高级弹幕开放测试】', url: 'https://web.archive.org/web/20110830124651/http://www.bilibili.tv:80/announcement/index_40.html' },
  { date: '2011-08-07', text: '【公告：播放器相关大修改&高级弹幕全面开放测试应用】', url: 'https://web.archive.org/web/20111115135126/http://www.bilibili.tv:80/announcement/index_41.html' },
  { date: '2011-10-07', text: '【公告：开放注册一日，更新新版会员中BETA】', url: 'https://web.archive.org/web/20111108010114/http://wiki.bilibili.tv:80/wiki/2011%E5%B9%B410%E6%9C%887%E6%97%A5' },
];

export const TAGLINES = [
  '前方高能，非战斗人员请撤离',
  '画质感人，但是真的好看',
  '考古队已就位',
  '当年的弹幕还在里面等你',
  '这些视频比你的 QQ 等级还老',
  '据说看完这一批的人都长大了',
  '音量先调小，当年的声音都很炸',
  '模糊是那个年代的滤镜',
  '换一批，再老一点',
  '十年后再看，还是这么好笑',
];

export const SEARCH_HINTS = [
  '搜一搜当年那首 BGM',
  '还记得那个 UP 主叫什么吗',
  '输入一个小时候的梗',
  '试试搜「坑爹」',
  '试试搜「实况解说」',
  '那首神曲叫什么来着',
];
