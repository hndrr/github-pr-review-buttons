# GitHub PR Review Buttons

GitHub の PR 画面に「Claudeでレビュー」「ChatGPTでレビュー」を追加します。選んだ Chrome 拡張のサイドチャットに、該当行へのレビュー投稿を依頼します。既存のログインを使うため、API キーや常駐サーバーは不要です。

**v1.1.0 から通常クリックで GitHub への投稿を依頼します。** 更新するには Violentmonkey または Tampermonkey で既存のスクリプトを開き、[github-pr-review.user.js](./github-pr-review.user.js) の全文で置き換え、保存して PR を再読み込みします。Mac 側の変更は不要です。

| ボタンの押し方 | 動作 |
| --- | --- |
| クリック | サイドチャットで行コメントと返信の投稿を依頼 |
| Option ＋ クリック | チャットへの貼り付けまで。送信前に依頼文を編集できます |
| Shift ＋ クリック | 投稿を依頼する文面のコピーだけ。Mac 側の設定なしで使えます |

## レビューの投稿先

- 新しい不具合や回帰は Files changed の該当行に、1件ずつ独立したスレッドとして投稿します。各指摘に重要度、発生条件、影響、最小限の修正案を含め、まとめて **Comment** でレビューを提出するよう依頼します。
- 同じ問題の既存スレッドには、新しい根拠や修正案がある場合だけ返信します。重複投稿、スレッドの解決、既存の下書きの送信、承認、変更要求、マージは依頼しません。
- 指摘や追記がない場合は投稿せず、チャットで報告します。行コメントを投稿できない場合は、PR 全体への通常コメントで代用せず、未投稿の内容と理由をチャットに残します。

スクリプトが行うのはサイドチャットへの依頼までです。GitHub への投稿は選択した AI が行うため、権限や確認操作が必要な場合があります。投稿結果はチャットで報告されるスレッドのリンクから確認できます。

## セットアップ

### 1. Chrome にボタンを追加

1. Mac の Google Chrome に [Violentmonkey](https://violentmonkey.github.io/get-it/) または [Tampermonkey](https://www.tampermonkey.net/) と、使いたい拡張 [Claude](https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn) または [ChatGPT](https://chromewebstore.google.com/detail/chatgpt/hehggadaopoacecdllhhajmbjkdcmajg) を入れ、サイドチャットにログインします。
2. `chrome://extensions/` でスクリプト管理拡張の「詳細」を開き、ユーザースクリプトの実行を許可します。Violentmonkey は拡張のメニューにある全体のスイッチもオンにします。
3. [github-pr-review.user.js](./github-pr-review.user.js) のコードを全文コピーします。スクリプト管理拡張の新規スクリプト画面で、初期コードをすべて置き換えて保存します。
4. GitHub の PR を再読み込みします。ボタンを **Shift ＋ クリック** すると依頼文をコピーできます。

### 2. Mac にショートカットを1つ作成

1. 「ショートカット」アプリの「設定」→「詳細」で「スクリプトの実行を許可」をオンにします。
2. 新しいショートカットに **`PR Review`** と名前を付けます。半角スペースが1つ入ります。
3. 「シェルスクリプトを実行」アクションを1つ追加し、シェルを `/bin/zsh`、入力を「ショートカットの入力」、入力の受け渡しを「引数として」にします。標準入力でも動作する構成です。
4. [pr-review-mac.sh](./pr-review-mac.sh) を最後の `JXA` の行まで全文コピーし、アクションの初期コードを置き換えます。ファイルの保存場所を指定する必要はありません。
5. PR を表示した Chrome で、サイドパネルを閉じた状態から **Option ＋ クリック** します。初回に Chrome が「ショートカット」を開くか確認したら許可します。macOS が Google Chrome と System Events の操作を求めた場合は、それぞれ許可します。
6. キー操作が許可されていない場合は「システム設定」→「プライバシーとセキュリティ」→「アクセシビリティ」で、エラーに表示されたショートカットの実行元を許可します。設定後、もう一度 PR から試します。

初回テストで残った下書きは、送信するか消してから次の依頼を実行してください。開いているチャットをそのまま使うので、別の PR と会話を分けたい場合は先に新規チャットに切り替えます。

## 動作と調整

- `github.com/<owner>/<repo>/pull/<番号>` とその配下が対象です。Files changed やコミット画面からも PR 本体の URL を渡します。対象の PR は選択したサービスの拡張が読み取ります。差分全体の取得は保証できません。
- 依頼内容はユーザースクリプトの `instructions` で変更できます。先頭行の「PRレビュー対象」と URL は Mac 側の照合に使います。実行のたびにクリップボードは依頼文で置き換わります。
- `chrome://extensions/shortcuts` の割り当てが異なる場合は Chrome 側の設定か Mac スクリプトの `targets` を変更します。初期設定は Claude が `⌘E`、ChatGPT が `⌘⇧.` です。
- 入力欄の検出を約6秒待ちます。選択した拡張の入力欄を確認できない場合や、下書きがある場合は貼り付けません。送信直前にも PR・入力欄・クリップボード・本文を確認します。入力先を特定できなければ、サイドチャットに手動で `⌘V` できます。
- パネルがすでに開いていて起動キーで閉じた場合は、開き直して入力欄を選びます。Chrome や拡張の更新でアクセシビリティ情報が変わると、自動入力が停止することがあります。

## テスト

```sh
node --test tests/review.test.mjs
zsh -n pr-review-mac.sh
```

Node.js の標準機能で画面遷移、両サービスのキー操作、送信前の中止条件を模擬します。Mac 実機での権限・フォーカス・拡張との接続は、このテストに含まれません。

[Mac の URL スキーム](https://support.apple.com/ja-jp/guide/shortcuts-mac/apd624386f42/mac) · [Claude in Chrome](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome) · [ChatGPT のサイドチャット](https://learn.chatgpt.com/docs/chrome-extension)
