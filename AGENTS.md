## Repo Focus

这个仓库是 `skill` CLI：从 GitHub 仓库发现、安装、更新、移除 agent skills。

当前公开契约比“实现优雅”更重要。改动前先确认你动的是实现细节，还是用户已经依赖的行为。

关键不变量：

- 支持的仓库输入只有 `owner/repo`、`https://github.com/owner/repo`、`git@github.com:owner/repo.git`。
- `owner/repo/skill` 是 `add` 的 shorthand，不是另一套独立协议。
- GitHub URL 必须指向 repo root；带额外 path 的 URL 应直接报错。
- 安装后的 skill ID 以 `{owner}/{repo}/{folder}` 为准，不保留上游隐藏目录层级。
- `find` 是公开搜索面；输出语义变更必须同步更新实现、测试和 README。
- `update` 的语义是：
  - `~` 更新已安装且仍存在的 skills
  - `-` 移除上游已不存在的 skills
  - `+` 仅报告新出现的 skills，不自动安装

## Architecture

- `src/main.ts` 只做入口装配和极轻量 argv 归一化，不承载业务规则。
- `src/index.ts` 是唯一的 `defineArgc` 声明：命令按文件懒加载，`--help` / `@doc.*` 不加载任何命令；`summary` ≤ 1.5 KB。
- `src/commands/*` 的 default export 是该命令（或 `favorite/index.ts` 的 group）的公共契约：命令名、参数、可见性、example、帮助文案都在这里收口；`runX` 做 orchestration，不要把解析、diff、路径规则、远程协议细节继续堆进去。
- `src/docs/*.md` 是编译期 `@doc` 文档（OKF frontmatter `description:`），`commands.md` 由构建从命令投影。
- `--help` / `@doc.*` 只在构建产物 `dist/skill` 里可用；`bun run src/main.ts <cmd>` 只跑命令。
- `src/lib/*` 放可复用逻辑；优先把纯决策和 effectful shell/file/network 操作拆开。
- 公开行为变更或 bug 修复应有对应的行为或回归测试；先检查 `test/*` 的现有覆盖，只补缺失的验证。

## References

- 发布机制：`reference/release.md`

## Change Checklist

涉及 CLI 契约的改动，默认一起检查这些面：

- `src/index.ts`、`src/docs/*.md`
- `src/types.ts`
- 对应 `src/commands/*`（含其 default export 的契约）
- 对应 `src/lib/*`
- 相关 `test/*.test.ts`
- `README.md`

逐项判断契约变更是否影响这些面，只更新受影响的内容；现有描述和测试已准确覆盖时保留。

## Verification

提交前至少按改动范围做对应验证：

```bash
bun run fmt
bun run typecheck
bun test
```

如果改动影响公开行为，优先再补一条真实 CLI 冒烟，例如：

```bash
bun run src/main.ts find seo
bun run build && dist/skill --help
```

## Local install after every change

On the user's machines `skill` is the release bundle in `~/.local/bin`,
installed by `hq tool.update`. A change is not done when
it merges or releases. It is done when the user's local `skill` runs it. The
user does not watch for this, so do it without being asked:

1. After the release workflow for your change succeeds, check whether the tool is
   installed: `command -v skill`. If it is not, stop here.
2. Run `hq tool.update "{ tools: ['skill'] }"`. It prints `before -> after`.
3. Check your change with the installed binary, for example `skill --help` or the
   command you changed.
4. Put the `before -> after` line in your final report.

If the release failed, report that. Don't install a local build in its place.
