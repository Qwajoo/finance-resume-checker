# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
- 2026-12-29 · Backlink anchors: stop exact-match anchors for homepage links; only brand and keyword_variant from now on. Also never publish a tool description claiming features the site lacks (e.g. "job-description keywords" pasting;  — owner's words: "首页外链精确匹配锚文本已达 80%（28/35，brand=0），后续所有首页外链强制切向品牌词（brand）和长尾变体词（keyword_variant），停止继续追加 exact 锚文本。" — why: Owner's W53 growth correction: anchor profile must diversify and external descriptions must match real functionality. (from dijiang:turn_cadc179a22334728a1ef)

## Never do
_(none yet)_

## Product decisions
- 2026-12-25 · Maker chose build: scripts/emit-backend-secrets-manifest.mjs exists in the repo, runs in postbuild, and writes dist/__shipsite/backend-secrets.json (shipsite.backend-secrets-manif — why: The Next build itself compiled and prerendered cleanly (16/16 pages); only the postbuild gate failed because scripts/emit-backend-secrets-manifest.mjs is absent from the working copy even though package.json postbuild invokes it. Memory ent (from run_4eeeeab3-59f)
- 2026-12-24 · Waffo live credentials: Live Merchant ID is a short string starting with MER_ (26 chars); the live private key is a raw single-line Base64 string (owner may paste it as PKCS#8 PEM). Waffo connection secret cards validate — why: Avoid re-issuing misrouted payment key cards and mislabeling the Waffo merchant ID format. (from dijiang:turn_d91964515f8b4966b9df)

## Open issues
- 2026-12-23 · finance-resume-checker：设计阶段的 render_draft 因 owner_browser_unavailable（当日浏览器配额）无法出图；首屏草稿已存于 render_draft（含 idle/ready/working/result 四态、控件 hover/focus 规则齐备），下一设计或构建运行可直接渲染或以该草稿为准，勿重画。 — why: self_check_draft 报 clear，check_design 契约 0 findings；渲染失败是平台当日配额，不是草稿缺陷。 (from run_9dd6470a-31f-design)

## Lessons
- 2026-12-25 · scripts/emit-backend-secrets-manifest.mjs must exist as a committed repo file, not just in a past run's workspace: package.json postbuild invokes it, and if it is missing the pre-deploy gate fails (MODULE_NOT_FOUND) and  — why: run_4eeeeab3 build failed only on that missing file while the Next build itself passed 16/16; restore the script in scripts/ (see muw2wg for its output contract). (from run_4eeeeab3-59f)
- 2026-12-25 · finance-resume-checker: the deploy archive must carry dist/__shipsite/backend-secrets.json (shipsite.backend-secrets-manifest.v1) via scripts/emit-backend-secrets-manifest.mjs in postbuild; it declares PAYMENT_TEST_*/PAY — why: Live Waffo key binding (orq_r6fe34aer4) failed on every attempt while test mode was ready; the fix ships with build check run_ turn 3 and any archive rebuilt without the postbuild step would break live binding again. (from run_3ae3fd67-ba2)
- 2026-12-23 · finance-resume-checker：规则/清单类内容不要做成同款小卡行，用带计数器序号的双栏纯列表；元数据里不用中点分隔串，编号不用「1 · 」形式。 — why: 反模板清单把同款卡片行与中点元数据列为实测痕迹，设计复核在首页草稿中发现并修复。 (from run_9dd6470a-31f-design)
