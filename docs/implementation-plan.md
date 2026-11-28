# 个人博客实施计划

目标：完成已确认的 Hexo 博客、GitHub/Gitee 联合代码提交日历和维护指南。
规格：当前聊天 outputs/博客建设方案.md。
执行方式：用户确认后要求直接编写，由本会话连续执行。
目录调整：D 盘根目录 ACL 禁止新建；使用已有可写的 D:\GITEE\personal-blog。新项目独立仓库，不修改算法仓库。

## 约束与检查重点
采用 Hexo + 自定义 EJS 主题，main 保存源码，Actions 发布 Pages。
只显示真实公开数据；统一上海时区；跨平台按 SHA 去重；按已关联账号识别本人，未关联邮箱需显式配置。
验证跨年日期、重复提交、分页失败不覆盖旧数据、其他作者排除、没有数据时的状态。

## 任务
- [x] 1. 先写日期、归属和去重测试，运行确认失败；实现 tools/activity.mjs 后通过测试。
- [x] 2. 实现 tools/sync.mjs：分页获取公开仓库和默认分支提交；逐来源原子更新、保留失败来源旧数据，输出 source/data/activity.json 与 source/_data/activity.json。
- [x] 3. 编写 notebook 主题的 layout、首页、归档、文章、项目与算法页，以及响应式样式和可键盘操作的日历。
- [x] 4. 编写 Markdown 入门文章、README、首次发布脚本和 GitHub Actions 工作流。
- [x] 5. 运行 npm test / npm run sync / npm run build / npm run check；本地浏览器验证桌面、手机和交互；记录部署状态。

## 视觉决策
面向来访者和作者本人，情绪为沉静；中低密度、暖色、半正式、低动效、少装饰、高文字对比。
以纸质技术手记为视觉主题，中文宋体标题和无衬线正文搭配，深绿关联真实提交记录。

## 执行记录
初始化前目录为空，无既有代码或测试。用户已确认规格并要求写博客，直接继续实施。

2026-11-28：7 个单元测试通过，构建生成 9 个 HTML 页面并通过站内资源检查。浏览器检查 375/768/1024/1440 宽度无整页横向溢出；验证来源切换、年份切换、日期明细、方向键、文章搜索、分类过滤、代码复制。代码块配置按 Hexo 8 的 syntax_highlighter 选项处理，不使用默认表格代码块。

独立只读复核无阻塞问题。首次同步 GitHub 1 条、Gitee 87 条完整历史记录；2026 年为 GitHub 1 条和 Gitee 21 条。账号使用既有 Git Credential Manager 认证，初始提交使用 GitHub noreply 邮箱。

已创建并推送 wmy718/wmy718.github.io；首次 GitHub Actions 构建与部署成功：https://github.com/wmy718/wmy718.github.io/actions/runs/46126710171 。
线上地址：https://wmy718.github.io/ 。
