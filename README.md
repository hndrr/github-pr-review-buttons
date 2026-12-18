# GitHub PR Review Buttons

Mac の Google Chrome で、GitHub の PR 画面に「Claudeでレビュー」と「ChatGPTでレビュー」を追加します。選んだ AI に、**Files changed の該当行へのコメントと既存スレッドへの返信**を日本語で依頼します。API キーや常駐サーバーは不要です。

> [!IMPORTANT]
> v1.1.0 では通常クリックで **GitHub への投稿を依頼します**。初回は Option を押しながらクリックすると、サイドチャットへの貼り付けまで確認できます。下書きを手動で送信すると投稿依頼が実行されます。

| 操作 | 動作 |
| --- | --- |
| Shift ＋ クリック | PR の URL と依頼文をコピー。Mac 側の設定は不要 |
| Option ＋ クリック | サイドチャットを開いて依頼文を貼り付け、送信前に停止 |
| 通常クリック | サイドチャットに依頼文を送信。選んだ AI がレビューと投稿を担当 |

どの操作でもクリップボードの中身が依頼文に置き換わります。

## v1.0.0 から更新する場合

1. Violentmonkey または Tampermonkey で既存の「GitHub PR Review • Claude / ChatGPT」を開きます。
2. [github-pr-review.user.js](./github-pr-review.user.js) の全文で置き換え、保存して PR を再読み込みします。設定済みの Mac 側の `PR Review` はそのまま使えます。
3. **Shift ＋ クリック**してテキストエディタに貼り付けます。先頭行に対象 PR の URL、続く本文に「GitHubに実際に投稿してください」とあれば更新済みです。

## 初めて使う場合

### 1. Chrome にボタンを表示する

1. GitHub にログインしている Chrome プロファイルに、[Violentmonkey](https://violentmonkey.github.io/get-it/) または [Tampermonkey](https://www.tampermonkey.net/) を入れます。使いたい AI の公式拡張 [Claude](https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn) または [ChatGPT](https://chromewebstore.google.com/detail/chatgpt/hehggadaopoacecdllhhajmbjkdcmajg) にもログインします。
2. アドレスバーに `chrome://extensions/` と入力し、スクリプト管理拡張の「詳細」で「ユーザー スクリプトを許可する」をオンにします。サイトへのアクセスが制限されている場合は `github.com` を許可します。
3. Violentmonkey を使う場合は、ツールバーのアイコンを押して **Violentmonkey 本体のスイッチ** をオンにします。個別スクリプトがオンでも、本体がオフだと実行されません。
4. [github-pr-review.user.js](./github-pr-review.user.js) を開き、コード欄のコピーボタンで全文をコピーします。スクリプト管理拡張で新規スクリプトを作り、初期コードをすべて置き換えて保存します。個別スクリプトもオンにします。
5. `github.com/<owner>/<repo>/pull/<番号>` を開いて再読み込みします。PR ヘッダーの直下に両方のボタンが表示されます。ヘッダーを検出できない画面では本文の先頭に表示されます。

### 2. サイドチャットの起動キーを確認する

PR のタブで使いたい拡張のキーを押し、サイドチャットが開くことを確認してから閉じます。

| 拡張 | Mac 側のスクリプトが送るキー |
| --- | --- |
| Claude | `⌘ E` |
| ChatGPT | `⌘ Shift .`（ピリオド） |

開かない場合は `chrome://extensions/shortcuts` で割り当てを確認します。別のキーを使う場合は、次の手順で貼り付けるコードの `targets` を合わせます。

### 3. Mac に「PR Review」を作成する

ボタンは macOS の「ショートカット」アプリに実行先を渡します。Claude と ChatGPT で共通のショートカットを1つ作ります。

1. 「ショートカット」アプリの「設定」→「詳細」で「スクリプトの実行を許可」をオンにします。
2. 「＋」で新規作成し、名前を **`PR Review`** にします。単語の間は半角スペース1つです。
3. 「シェルスクリプトを実行」アクションを1つ追加し、下表のとおり設定します。
4. [pr-review-mac.sh](./pr-review-mac.sh) の全文をコピーして、アクション内の初期コードをすべて置き換えます。末尾の `JXA` だけの行も含めます。

| 設定項目 | 値 |
| --- | --- |
| シェル | `/bin/zsh` |
| 入力 | 変数「ショートカットの入力」を選択 |
| 入力の受け渡し | 「引数として」。標準入力にも対応 |

### 4. 投稿せずに動作を確認する

1. Chrome で対象の PR を開き、サイドパネルを閉じた状態で **Option ＋ クリック** します。ショートカットアプリの再生ボタンから単独で実行すると、対象 PR の情報が渡りません。
2. 初回に Chrome が「ショートカット」を開くか確認したら許可します。macOS から Google Chrome と System Events の操作を求められた場合は、それぞれ許可します。
3. サイドチャットの入力欄に対象 PR の URL と依頼文が入り、未送信のまま止まれば成功です。**テスト用の下書きは送信せずに消します。** 既存の下書きがあると、次の自動入力は停止します。

### 5. レビューを依頼して投稿結果を確認する

対象の PR で使いたい AI のボタンを通常クリックします。Files changed やコミットの画面からでも PR 本体の URL が渡ります。既存の会話を引き継ぐため、PR ごとに分ける場合は先に新規チャットを開いておきます。

- **新しい指摘**は原因となる差分行または行範囲に、1件につき1つのスレッドを作るよう依頼します。重要度、発生条件、影響、最小限の修正案を記載し、1件のレビューとして **Comment → Submit review** で提出します。
- **既存の指摘**には追加の根拠や修正案がある場合だけ、そのスレッドに返信します。新たな指摘も追記もなければ GitHub には投稿しません。
- **投稿結果**はチャットの新規スレッド数、返信数、各リンクから確認します。行に投稿できない場合は Conversation への通常コメントで代用せず、未投稿の指摘と理由、未確認の範囲をチャットに残すよう依頼します。

スクリプトが自動化するのはチャットへの依頼送信までです。GitHub の操作には AI 側で追加の確認が必要な場合があります。依頼文では既存の未送信レビューの変更・送信、スレッドの解決、Approve、Request changes、マージ、コード変更を禁止しています。

## うまく動かないとき

### 「osascriptにはキー操作の送信は許可されません。 (1002)」

Mac がキー操作をブロックしています。ショートカット内の「スクリプトの実行を許可」と、Mac を操作するためのアクセシビリティ権限は別の設定です。

1. Mac の「システム設定」→「プライバシーとセキュリティ」→「アクセシビリティ」を開き、「ショートカット」をオンにします。一覧にない場合は「＋」から「ショートカット」アプリを追加します。
2. PR に戻り、サイドパネルを閉じて **Option ＋ クリック** で再確認します。
3. macOS 15 以降で同じエラーが続く場合、[ShortcutsActions の許可で解消した報告](https://www.reddit.com/r/shortcuts/comments/1cxzfbc/shortcuts_is_not_allowed_to_send_keystrokes/)があります。追加が必要な場合は「＋」→ `⌘ Shift G` で `/System/Library/CoreServices/ShortcutsActions.app` を指定します。実行元は macOS のバージョンや起動方法によって異なります。

### その他の症状

| 症状 | 確認すること |
| --- | --- |
| ボタンが出ない | PR 詳細画面で、Chrome の実行許可、Violentmonkey 本体、個別スクリプトの3か所を確認し、再読み込みします。 |
| ショートカットアプリが開くだけ | 名前が `PR Review` と一致するか、アクションに「ショートカットの入力」が渡っているか確認します。 |
| パネルが閉じた、または入力欄を検出できない | パネルを閉じた状態から試します。スクリプトは約6秒間、対象のチャット入力欄を待ちます。手動で貼り付ける場合は、入力先を確認して `⌘ V` を押します。 |
| 貼り付けや送信の前に停止した | 別タブへの移動、クリップボードの変更、既存の下書き、入力先や本文の不一致がないか確認します。再実行前に送信済みかどうかを確認します。 |
| チャットに回答が出たが GitHub に投稿されない | 依頼文のバージョン、AI 側の操作許可や確認待ち、未投稿理由を確認します。再依頼の前に Files changed で既存のスレッドを確認します。 |

## 依頼文の変更とテスト

文面はユーザースクリプトの `instructions` で変更できます。先頭行の「PRレビュー対象」と URL は Mac 側の照合に使います。

```sh
node --test tests/review.test.mjs
zsh -n pr-review-mac.sh
```

テストは画面遷移、依頼内容、両拡張のキー操作、送信を中止する条件を模擬します。Mac 実機での権限やフォーカス、GitHub への実投稿は検証対象外です。

[Mac の URL スキーム](https://support.apple.com/ja-jp/guide/shortcuts-mac/apd624386f42/mac) · [アクセシビリティの許可](https://support.apple.com/ja-jp/guide/mac-help/mh43185/mac) · [Claude in Chrome](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome) · [ChatGPT のサイドチャット](https://learn.chatgpt.com/docs/chrome-extension)
