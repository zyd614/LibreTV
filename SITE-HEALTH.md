# LibreTV 站点巡检

[查看巡检记录](https://github.com/zyd614/LibreTV/actions/workflows/site-health.yml) · [片库更新](https://github.com/zyd614/LibreTV/actions/workflows/update-catalog.yml) · [网盘索引更新](https://github.com/zyd614/LibreTV/actions/workflows/update-shares.yml)

巡检安排在北京时间每天 11:27，普通推送到 main 时也会运行。仓库管理员可以在 Site health 页面点 Run workflow 手动复查。计划任务的实际开始时间以 Actions 为准。

## 怎样读结果

打开一次运行的 Summary 查看上次成功的时间、提交、链接和本次检查结果。首次运行没有历史记录。失败时展开标红的步骤查看错误详情。

- 索引检查读取两个 JSON 文件。片目按片名、年份和类型去重，网盘分享按索引键去重。单个来源超过 48 小时未更新会标出数量，整个索引超过 48 小时未更新则失败。
- 片库和网盘的每日采集会在发布前检查数据。来源缺失、来源为空或条目总量比更新前减少超过 30% 时中止发布。遇到有意下架或调整规模的情况，应先核对变化，再通过单独提交完成变更。
- 站点检查读取首页、搜索分享页、播放页、旧播放入口和关于页。日志记录每个入口的 HTTP 状态、取回页面的耗时及可用的 Cloudflare Ray ID，便于核对访问异常。它核对关键控件、首页与播放页的访问配置、资源版本及文件内容。发布后若仍读到旧版本，最多等待约 210 秒再报告失败。
- 如果正式域名首页拒绝 GitHub 的巡检请求并返回 HTTP 403，巡检会在任务和摘要中发出明确警告，再核对本项目的 Pages 生产站点。此时绿色结果只说明部署文件通过检查，主域名可达性仍待确认。请在实际使用的网站网络上执行下方最后一条命令，默认严格检查正式域名。其他 HTTP 错误、文件不一致和访问配置缺失仍会导致检查失败。
- 巡检不提交访问密码，也不读取观看历史。它无法判断每条第三方线路的可播性、画质或节目内容。复测具体影片请打开设置中的「源管理与订阅」，使用「点播检测」。

## 本地复查

使用 Python 3.12、requests 和 Node.js 22。在仓库根目录执行以下命令。最后一项将当前工作区与正式站点比较，应在目标版本部署完成后运行。

```sh
node --test tests/*.test.js
python -B -m unittest discover -s tests -p 'test_*.py'
python scripts/check_site.py --local
python scripts/check_site.py --wait 210
```

## 发布异常时

1. 先对照最新 main 和 Cloudflare Pages 的部署提交。若有较新的发布正在进行，等待完成后重新运行检查。不要用旧任务的失败结果判断最新版本。
2. 采集任务在推送前失败时，原有索引继续服务。检查失败来源和最近一次采集日志，修复后手动重跑对应的采集任务。
3. 若损坏的索引已经发布，先从最后一次成功的检查复制提交号。确认该版本的数据仍有效，再从最新 main 创建修复分支。仅恢复损坏的文件，避免回退同期其他人的修改。以下示例恢复影视片库，恢复网盘时将文件替换为 `js/shares.json`。

```sh
git restore --source=<上次通过的提交号> -- js/catalog.json
node scripts/build-assets.mjs --versions-only
node --test tests/catalog.test.js
git diff --stat
```

4. 审核差异后按正常流程发布并重跑巡检。若恢复的快照已经超过 48 小时，先恢复采集再复查。代码回归可用 `git revert <问题提交号>` 生成反向提交，重新构建版本号并测试。巡检本身只有读取权限，不会自动回退线上版本。
