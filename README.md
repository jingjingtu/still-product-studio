# STILL · 商品影像工作室

单输入区 + Chat 流的商品图生成页面。本地 Node 服务调用 Dify Chatflow API，不使用 iframe。

## 本地运行

需要 Node.js 22 或更高版本。首次安装：

```sh
npm install --fetch-retries=0 --fetch-timeout=20000 --no-audit --no-fund
npm run configure
npm run build
npm start
```

打开 http://localhost:3000 。本机已完成密钥配置，无需再次输入。开发模式用 `npm run dev`。
服务只监听 127.0.0.1，不能直接用手机访问本机局域网地址；页面本身已适配手机尺寸。需要对外发布时另行配置 HTTPS、登录鉴权与访问限额。

## 功能与验收

1. 点击上传、拖入或粘贴一张商品照，也可点「用这张相机试试」加载用户提供的原图。
2. 所有图片在浏览器重编码为 JPEG，最大边 2560px、压缩到 3,000,000 bytes 以内；展示处理前后体积。HEIC/HEIF 在浏览器解码，其他常见图片格式由浏览器原生解码。不支持损坏照片或超过 50 MB 的原图。
3. 选择比例：1:1、3:4、4:3、2:3、3:2、16:9、9:16；选择三种场景之一；数量 1–4，默认 2。
4. 可选填创作描述，点击生成或按 Enter；Shift + Enter 换行。
5. 观察真实 Dify 节点名称、状态和等待秒数。没有伪造百分比。刷新页面可恢复本机当前浏览器的任务。
6. 结果按图片墙排列，点击放大、Esc 关闭、每张下载。每次实际返回的图片都会保留，数量不符会明确提示。
7. 「沿用设置」或「恢复这次设置」回填原图及参数，不会自动扣费重新生成；需要再次点击生成。
8. 「新建对话」清空当前可见流但不删除本地结果。生成期间禁止重复提交和新建对话。

## API 与密钥

实际读取过 `/info`、`/parameters`，应用为 `advanced-chat`，名称「商品场景图生成器」。对应入参：

```json
{
  "inputs": {
    "product_image": {"type":"image","transfer_method":"local_file","upload_file_id":"…"},
    "ratio": "1:1",
    "scene": "两种都要",
    "count": 2
  },
  "query": "用户的场景描述",
  "response_mode": "streaming",
  "user": "服务端签名 Cookie 对应的用户 ID",
  "auto_generate_name": false
}
```

先 `POST /files/upload`，再 `POST /chat-messages`。输入图片是开始节点的 `product_image`，不是被关闭的聊天附件入口。每次新生成建立独立 Dify 会话，确保开始节点的图片、比例、场景、数量都生效；Chat 流连续显示每次创作，但不共享 Dify 隐式记忆。继续修改时沿用原图与设置，并在输入框明确描述要求。

密钥用 AES-256-GCM 加密保存于 `.env`，解密主密钥在 `.secrets/master.key`，二者仅服务端读取、文件权限 600，均被 Git 忽略。生产静态目录只有 `dist`，浏览器收不到密钥或密文；没有把“前端加密”当成凭证保护。具备本机账户文件读取权限的人仍可以解密，本地加密不替代主机安全或生产 Secret Manager。

使用 HttpOnly / SameSite=Strict 签名会话 Cookie、同源检查、localhost Host 检查和结果所有权检查。下载接口只接受本服务已经保存的结果 ID，不是任意 URL 代理。Dify 返回的图片下载仅允许公网 HTTPS，逐次校验重定向并固定 DNS 解析结果，不把 Dify 授权头转发到图片主机。

## 任务与网络行为

- `.data/jobs.json` 存储任务，`.data/<任务 ID>/` 存储原图与生成结果，目录均不提交 Git。文件持久保存直到用户手动清理。
- Dify 流按节点事件更新，处理 message / message_replace / message_file / workflow_finished 等事件。工具输出和回复中的图片地址会被提取、本地保存。
- 只有收到流程完成事件且有图片，才显示生成完成；Dify 错误、没有图片、网络中断、下载失败都有明确提示，已有图片保留。
- 请求最长 6 分钟。网络出错不会自动重新上传、重新生成或重试下载。前端进度通道断开也不自动重连，需手动刷新确认后台状态。
- 任务在浏览器刷新后可继续，但本地 Node 进程必须保持运行；Node 重启时将未完成任务标记为中断。
- API 网络断开可能发生在 Dify 已接单之后。刷新先确认任务状态，避免盲目重复生成。

## 官方参考

- [Chatflow API](https://docs.dify.ai/en/api-reference/guides/chatflow)
- [上传文件](https://docs.dify.ai/en/api-reference/files/upload-file)
- [发送聊天消息](https://docs.dify.ai/en/api-reference/chat-messages/send-chat-message)
- [获取应用参数](https://docs.dify.ai/en/api-reference/applications/get-app-parameters)
- [流式事件](https://docs.dify.ai/en/api-reference/guides/streaming)

没有编写自动化测试。验证采用生产构建、前端密钥扫描、真实浏览器手动操作及真实 Dify 生成。

## 当前交付状态

2026-12-02：用户修正 Dify 迭代节点后，真实生成已跑通。相机原图、1:1、两种都要、2 张，约 37 秒完成，输出 2 张 1024 × 1024 图片。图片墙、放大、Esc 关闭、逐张原图下载、刷新保留及手机布局检查均通过。Dify 重复返回的图片已按文件地址和 SHA-256 内容去重。验收记录见 [DIFY-TROUBLESHOOTING.md](./DIFY-TROUBLESHOOTING.md)。没有编写自动化测试。
