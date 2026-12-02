# STILL / 商品影像工作室

## 1. Visual Theme & Atmosphere
暖白纸张、森林绿、编辑式衬线标题、细线网格、宽松留白。页面是一个安静的创作工作台。单输入区和纵向对话流，不增加仪表盘、侧栏或无用导航。用户已授权自由发挥；采用 L1 精致静态交互，CSS only。

## 2. Color Palette & Roles
```css
:root {
 --bg:#f5f4ef; --surface:#fffefa; --surface-alt:#eeeee6; --surface-hover:#e8ebe2;
 --border:#dcded3; --border-hover:#a3b19f; --text:#253d31; --text-secondary:#5f6c61;
 --text-tertiary:#727b70; --accent:#284e37; --accent-hover:#193d28;
 --accent-soft:#e6ecdf; --success:#527049; --error:#a74632; --warning:#967542;
 --bg-rgb:245,244,239; --accent-rgb:40,78,55; --white:#ffffff;
}
```
颜色只通过变量引用。深绿用于主要行动；错误使用文字和图标双重表达。

## 3. Typography Rules
```css
@import url('https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;600;700&family=Noto+Serif+SC:wght@400;500;600&display=swap');
```
中文正文 Noto Sans SC / PingFang SC / Microsoft YaHei；标题 Noto Serif SC / Songti SC / serif；英文展示 Georgia。H1 52–60px，移动端 34px；H2 24px；正文 15px，行高 1.75，字距 .02em；标签 11–13px。禁止渐变标题、文字阴影、科技发光字、仅英文字体。

## 4. Component Stylings
```css
button,a,select,textarea { transition:background .18s,border-color .18s,transform .18s; }
button { border:1px solid var(--border); background:var(--surface); color:var(--text); }
button:hover,a:hover { background:var(--surface-hover); }
button:active { transform:translateY(1px); }
button:focus-visible,a:focus-visible,select:focus-visible,textarea:focus-visible { outline:2px solid var(--accent); outline-offset:4px; }
button:disabled,select:disabled,textarea:disabled { opacity:.5; cursor:not-allowed; }
.primary { background:var(--accent); color:var(--white); border-color:var(--accent); }
.primary:hover { background:var(--accent-hover); }
.card { border:1px solid var(--border); border-radius:18px; background:var(--surface); }
.card:hover { border-color:var(--border-hover); }
.badge { background:var(--accent-soft); color:var(--accent); border-radius:99px; padding:4px 10px; }
```
导航仅品牌和新建对话。上传缩略图有移除按钮；比例和场景使用原生 select；数量四个分段按钮。下载为每张结果图上的明确按钮。进度有真实节点名称、计时和步骤列表，不伪造百分比。

## 5. Layout Principles
桌面总容器最大 1200px，对话和输入最大 900px；左右安全距 40px，移动端 20px。8px 间距体系，主要段落 32–56px。空状态顶部 editorial 编号和大标题，下方装饰画框（CSS 线稿，无虚假生成示例），输入卡，再下方说明。进入对话后标题收起，输入停靠底部。
```css
.gallery { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; }
```
图片保持真实比例，object-fit:contain，不裁剪生成图。

## 6. Depth & Elevation
背景无投影；输入卡 `0 10px 40px rgba(var(--accent-rgb),.04)`；浮动操作 `0 4px 14px rgba(var(--accent-rgb),.1)`。细边框与留白优先于层叠卡片。

## 7. Animation & Interaction
L1。无 JavaScript 动效依赖。入场和上传缩略图淡入，生成状态使用旋转图标，输入区边框在拖入时增强。
```css
@keyframes enter { from { opacity:0; transform:translateY(12px); } to { opacity:1; transform:none; } }
@keyframes spin { to { transform:rotate(360deg); } }
.enter { animation:enter .45s ease both; }
.spinner { animation:spin 1.5s linear infinite; }
@media(prefers-reduced-motion:reduce) { *,*::before,*::after { animation:none!important; transition:none!important; scroll-behavior:auto!important; } }
```
滚动采用原生滚动，无劫持；只在发送新任务时滚到新消息，进度更新不抢滚动位置。

## 8. Do's and Don'ts
Do：单一输入；真实进度；展示上传前后体积；保留完整结果图；键盘可操作；错误可重试；尊重减少动态效果。
Don't：不嵌入 Dify iframe；不展示密钥或密文；不造假进度；不用示例图冒充结果；不用表情符号代替图标；不做侧栏；不添加虚假功能按钮；不强制固定图片裁切；不显示供应商内部变量。

## 9. Responsive Behavior
>1000px：宽留白、左右两部分 hero；601–1000px：缩小装饰；≤600px：隐藏装饰，参数栏换行，结果单列，输入适应屏幕，所有触摸操作≥44px。
```css
@media(max-width:600px) { .gallery { grid-template-columns:1fr; } button,select { min-height:44px; } }
```

## 本地运行补充
用户要求网络出错即停。实现阶段不请求远程字体，使用已安装的 Noto / PingFang SC / Songti SC 回退链，避免页面初始化依赖字体 CDN。上方 Google Fonts 地址仅作为未来自托管字体来源。相机原图来自用户上传，示例按钮会真实读取原图，没有生成结果占位。
