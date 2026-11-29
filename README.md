# Minyu · 技术手记

源码位置：`D:\GITEE\personal-blog`。项目是独立的 Hexo 博客，不修改旁边的 `study_code` 算法仓库。

## 先看博客

在 PowerShell 中运行：

```powershell
cd D:\GITEE\personal-blog
npm.cmd start
```

打开 http://127.0.0.1:4000/ 。保持终端运行，结束按 Ctrl+C。也可以双击 `tools\preview.cmd`。

如果提示端口 4000 已占用，可能已经启动了预览，先打开该地址查看。换端口可以用 `npm.cmd start -- --port 4001`。

换电脑后，先安装 Node.js 22 或更新版本与 Git，再在项目根目录运行 `npm.cmd ci` 安装锁定依赖。PowerShell 如果禁止执行 npm.ps1，使用这里的 `npm.cmd`，无需更改系统执行策略。

## 第一次发布到 GitHub

目标仓库为 `wmy718/wmy718.github.io`，上线网址为 https://wmy718.github.io/ 。

发布前可以依次执行检查：

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run check
```

这个项目配有首次发布脚本，读取 Windows Git Credential Manager 已有的 GitHub 登录状态，令牌只在进程内存中使用，不会写入代码或日志。

```powershell
node tools/publish.mjs --check
```

首次发布：

```powershell
node tools/publish.mjs --deploy
```

脚本会验证账号必须是 `wmy718`，新建博客专属公开仓库，提交并推送博客源码，设置 Pages 为 GitHub Actions，启动发布，并等待任务结果。若发现目标仓库已存在且有代码，本地又未连接该仓库，脚本会停止以避免覆盖已有工作。

如果提示没有登录，请使用 GitHub Desktop 登录 GitHub 并克隆仓库，或通过你已安装的 Git Credential Manager 完成 GitHub 登录。不要把密码或 Token 写进代码。浏览器的 GitHub 登录与 Git 命令的登录不是同一件事。

手动方式：在 GitHub 新建名为 `wmy718.github.io` 的公开**空仓库**，然后在本项目中初始化 Git（仅未初始化时运行），将代码推送到 `main`。进入 Settings → Pages → Source，选择 **GitHub Actions**；再在 Actions → 发布博客 → Run workflow 手动运行一次。已有本地提交时无需重新初始化。

博客源码保存于 `main`。网站产物由 Actions 上传给 Pages，不用创建或维护 `gh-pages`，也不用执行 `hexo deploy`。

## 写一篇新文章

```powershell
cd D:\GITEE\personal-blog
npm.cmd run new -- "my-first-note"
```

编辑 `source/_posts/my-first-note.md`，将 `title` 改为中文标题，修改分类与简介。日期填实际时间，未来日期的文章默认不发布。

```yaml
---
title: 我的一次算法练习
date: 2026-11-28 18:00:00
categories:
  - 算法笔记
tags:
  - 哈希表
description: 记录解题思路、复杂度和实现。
---
```

正文支持 Markdown。图片放 `source/images/`，文章中使用 `![图片说明](/images/文件名.png)`。

## 日常发布三条命令

首次连接完成后，在**博客目录**中检查并上传修改：

```powershell
git status
git add .
git commit -m "文章：新增哈希表算法题解"
git push
```

`git status` 查看改动；`git add` 选入本次提交；`git commit` 本地保存版本；`git push` 上传到远程。上传后 GitHub Actions 自动更新网站。`-m` 后面可以用中文，说清楚这次改了什么。

不要上传 `node_modules/`、`public/` 或密码。前两项已在 `.gitignore` 中排除。`public/` 是自动生成的网站，不直接编辑。

## 项目怎样进入博客

项目代码继续推送到它自己的 GitHub 仓库。项目列表在下次博客数据同步时读取你的公开自有非 Fork 仓库，排除本博客仓库。想写详细介绍，就新增一篇“项目实践”分类文章，放上仓库地址、运行方式、截图和实现思路。

算法代码继续在 `D:\GITEE\study_code` 中提交、推送到 Gitee。写题解时，在博客目录新增“算法笔记”文章并链接对应算法文件。

**在哪个目录执行 Git 命令，就更新哪个项目。** 不要把算法目录或整个 Java 项目复制进 `source/_posts`。

## 分支怎么用

`main`、`master` 都是分支名。博客用 `main`；Gitee 算法仓库目前用 `master`。日常个人小修改先在主分支提交就可以，不必每次新建分支。

较大改动可以新建：

```powershell
git switch -c feat/search
git add .
git commit -m "新增：搜索功能"
git push -u origin feat/search
```

在网页发起 Pull Request 并合并回 `main`，博客才自动发布。日历只统计默认分支历史，未合并的功能分支不计入。

## 联合提交日历

首页和算法页使用按日期分组的提交时间线，显示平台、头像、仓库、分支、提交说明及原始链接。项目页同步 GitHub Star 数，点击 README 旁的箭头可展开项目文档。

## 作者后台

博客页脚的“作者登录”进入 [线上作者后台](https://minyu-blog-author.reassuringfly4.chatgpt.site/)。用 GitHub 的 `wmy718` 账号登录，可在不同电脑上管理栏目、笔记、页面文案与关于页。

首次点击“使用 GitHub 登录”后，按预填配置确认私人作者应用，并将应用只安装到 `wmy718.github.io` 仓库。后续直接 GitHub 登录即可。

“保存”写入云端工作区，“发布”把更改提交到 GitHub，由 Actions 构建上线。工作区会保留草稿和未发布修改；后台按版本检查多人或多窗口编辑，远程仓库有新提交时会提示同步。

栏目可先创建再写文章，笔记有草稿/公开状态。页面文案在“网站文案”中按首页、手记、项目、算法和页脚分组修改。原文作为默认配置保留在 `source/_data/editorial.json`。

后台源码：`D:\GITEE\personal-blog-author`。公开博客保持只读，编辑权限由后台验证 GitHub 账号与应用安装权限。

## 手动更新统计

`settings.json` 配置 GitHub/Gitee 账号、排除仓库和 Gitee 算法仓库列表。默认 Gitee 统计 `study_code`。

```powershell
npm.cmd run sync
npm.cmd run build
```

数据来自两家平台的公开 API，完整分页读取当前默认分支历史。只收录平台明确关联本人账号的作者；历史提交邮箱无法关联时，在 `emails` 数组加入确认属于本人的邮箱重新同步。数据文件不输出邮箱。

按上海时区的 author date 归档，相同 SHA 跨平台去重；只数代码提交，不数 Issue/PR，不等同解题数。失败时各来源独立保留旧快照并标记过期；不会用空数据覆盖旧历史。默认分支重写历史、仓库删除或转私有会改变后续统计。

Actions 在博客源码推送后运行，并计划每 15 分钟刷新（每小时第 7、22、37、52 分钟，UTC）；GitHub 定时任务可能延迟，页面以最近成功同步时间为准。公开仓库长期无活动时，GitHub 可能暂停定时任务，可到 Actions 手动重新启用。手动更新：Actions → 发布博客 → Run workflow。

首次仓库没有成功同步、接口限流或不可达时，查看页面同步状态和 Actions 日志。公开接口需要可用网络，无需向访客暴露 Token。

## 目录速查

| 文件 | 用途 |
| --- | --- |
| `_config.yml` | 标题、作者、网址、语言 |
| `settings.json` | 双平台数据源配置 |
| `source/_posts/` | Markdown 文章 |
| `source/images/` | 图片 |
| `source/about/index.md` | 关于页面文字 |
| `themes/notebook/` | 自定义主题与前端交互 |
| `tools/sync.mjs` | 真实数据同步 |
| `tools/activity.mjs` | 日期、作者归属、去重与统计 |
| `.github/workflows/pages.yml` | 自动同步、测试、构建与发布 |

Git 入门、项目与题解发布、双平台统计的参考指南保存在源码的 `docs/guides/`。

参考：[Hexo GitHub Pages 官方文档](https://hexo.io/docs/github-pages)、[GitHub Pages 自定义工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。
