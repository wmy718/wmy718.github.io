# 作者后台实施说明

目标：公开博客保留作者入口，作者在任意电脑的浏览器中通过 GitHub 登录，管理栏目、Markdown 笔记、页面模块文案并发布。GitHub Pages 保留公开展示，独立线上后台负责鉴权、编辑与 GitHub 发布。

线上后台使用 GitHub 私人应用的 OAuth 登录，GitHub /user 校验账号 wmy718 与固定用户 ID。应用通过 Manifest 流程预填配置，首次由作者确认创建并只安装到博客仓库。随机会话使用 HttpOnly / Secure Cookie，OAuth 使用单次 state 与 PKCE，写接口验证 Origin 与 CSRF。页面不接收 GitHub 令牌。用户名密码和本机服务方案已按用户最新要求撤回。

后台源码位于 D:\GITEE\personal-blog-author，部署到 https://minyu-blog-author.reassuringfly4.chatgpt.site/ 。私有 D1 数据库存储应用凭据、作者会话与持久工作区。内容按固定白名单编辑 source/_data/editorial.json、columns.json、Markdown 文章目录与关于页面。版本校验防止多电脑覆盖；发布锁阻止发布期间写入。删除笔记后，历史可从 GitHub 恢复；删除仍有文章的栏目会提示先调整文章。

后台提供栏目、笔记、页面文案、关于页与发布界面。保存进入云端工作区，发布检查远程版本后通过 GitHub Git Trees API 提交受控文件并更新 main。GitHub Actions 运行博客测试、构建与链接检查，后台通过公开构建版本确认上线。现有文章的自定义元信息保留。

验证：未登录/错误登录/错误Origin/错误CSRF、路径穿越、内容版本冲突、笔记增改删除、栏目持久化、文案读写、发布预检查，以及网页登录与编辑交互。发布动作只针对本博客仓库。
