# archive/REFERENCES.md

<!-- A L53-63 -->
## 参考にした公式・一次資料
- [GitHub Actions の安全な運用](https://docs.github.com/en/actions/reference/security/secure-use)：権限を最小化し、外部 Actions は完全なコミット SHA に固定。
- [GitHub のブランチ保護](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)：必須チェックやレビューで公開を制御。
- [GitHub Actions の定時起動](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)：予定時刻どおりの起動を前提にしない。
- [Playwright のテスト指針](https://playwright.dev/docs/best-practices)：利用者が見える挙動で検証する。
- [web.dev の PWA 更新ガイド](https://web.dev/learn/pwa/update)：本体とキャッシュ、オフライン用データの更新を設計する。
- [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/)：色だけに頼らず、コントラストや操作領域を確保する。
- [OWASP の権限制御ガイド](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)：許可がない操作は拒否し、リクエストごとに権限を確認する。
- [Apple HIG：画面内の文章](https://developer.apple.com/design/human-interface-guidelines/writing)：操作ラベルを簡潔で具体的にする。
- [GOV.UK Design System：ボタン](https://design-system.service.gov.uk/components/button/)：主操作を他の操作と見分けられるようにする。
