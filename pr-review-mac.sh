# Mac「ショートカット」→「シェルスクリプトを実行」に全文を貼り付ける。
# シェルは /bin/zsh。ショートカットの入力を標準入力または引数として渡す。
request="${1:-$(/bin/cat)}"
/usr/bin/osascript -l JavaScript - "$request" <<'JXA'
ObjC.import('AppKit');
ObjC.import('ApplicationServices');

const targets = {
  claude: {
    key: 14, modifiers: ['command down'], // ⌘E
    extension: 'fcoeoabgfenejglbffodgkkbkcdhcgfn', host: 'claude.ai'
  },
  chatgpt: {
    key: 47, modifiers: ['command down', 'shift down'], // ⌘⇧.
    extension: 'hehggadaopoacecdllhhajmbjkdcmajg', host: 'chatgpt.com'
  }
};

function ax(element, name) {
  if (!element) return null;
  const ref = Ref();
  if ($.AXUIElementCopyAttributeValue(element, $(name), ref) !== 0) return null;
  return ObjC.castRefToObject(ref[0]);
}
function textOf(value) {
  if (!value) return '';
  const str = ObjC.unwrap(value);
  return typeof str === 'string' ? str : '';
}
function urlOf(area) {
  const url = ax(area, 'AXURL');
  if (!url) return '';
  try { return textOf(url.absoluteString) || textOf(url); }
  catch (_) { return textOf(url); }
}
function clean(text) {
  return text.replace(/\r\n?/g, '\n').replace(/\n+/g, '\n').replace(/[\u200b\ufeff]/g, '').trim();
}

// サイドパネル内のエディタだけを許可。GitHubの本文・コメント欄やアドレスバーは除外する。
function editor(app, target) {
  const field = ax(app, 'AXFocusedUIElement');
  const role = textOf(ax(field, 'AXRole'));
  if (role !== 'AXTextArea' && role !== 'AXTextField') return null;
  if (textOf(ax(field, 'AXSubrole')) === 'AXSearchField') return null;
  if (role === 'AXTextField') {
    const multi = ax(field, 'AXMultiline');
    const id = textOf(ax(field, 'AXDOMIdentifier'));
    if (!(multi && ObjC.unwrap(multi)) && id !== 'prompt-textarea' && id !== 'chat-input') return null;
  }
  let node = field;
  for (let i = 0; node && i < 48; i++) {
    if (textOf(ax(node, 'AXRole')) === 'AXWebArea') {
      const url = urlOf(node);
      if (url.indexOf('chrome-extension://' + target.extension + '/') === 0) return field;
      // サイドパネルが公式サイトをiframeに読み込む場合。
      if (url.indexOf('https://' + target.host + '/') === 0) return field;
      if (url && url !== 'about:blank') return null;
    }
    node = ax(node, 'AXParent');
  }
  return null;
}

function run(argv) {
  const match = /^(claude|chatgpt)\|(send|draft)\|(https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*)$/.exec(String(argv[0] || '').trim());
  if (!match) throw new Error('ショートカットの入力を確認してください。GitHubのPR画面から実行します。');
  const target = targets[match[1]], url = match[3];
  const chrome = Application('Google Chrome');
  const events = Application('System Events');
  const board = $.NSPasteboard.generalPasteboard;
  const readPrompt = () => clean(textOf(board.stringForType($.NSPasteboardTypeString)));
  const prefix = 'PRレビュー対象 ' + url + '\n';
  const prompt = readPrompt();
  if (prompt.indexOf(prefix) !== 0 || prompt.length <= prefix.length)
    throw new Error('依頼文とPRが一致しません。PR画面のボタンを押し直してください。');
  if (prompt.length > 4000)
    throw new Error('依頼文が4,000文字を超えています。instructionsを短くしてください。');
  const stamp = board.changeCount;
  if (!chrome.running() || !chrome.windows.length) throw new Error('Chromeが開いていません。');
  const tab = chrome.windows[0].activeTab.id();
  function checkTab() {
    const active = chrome.windows[0].activeTab;
    const base = active.url().split(/[?#]/)[0];
    if (active.id() !== tab || (base !== url && base.indexOf(url + '/') !== 0))
      throw new Error('開いているタブまたはPRが変わったため停止しました。');
  }
  checkTab();
  chrome.activate();
  const front = () => $.NSWorkspace.sharedWorkspace.frontmostApplication;
  for (let n = 0; n < 20 && textOf(front().bundleIdentifier) !== 'com.google.Chrome'; n++) delay(0.05);
  if (textOf(front().bundleIdentifier) !== 'com.google.Chrome') throw new Error('Chromeが前面にありません。');
  const pid = front().processIdentifier;
  const app = $.AXUIElementCreateApplication(pid);
  function guard() {
    checkTab();
    if (front().processIdentifier !== pid || board.changeCount !== stamp || readPrompt() !== prompt)
      throw new Error('操作先かクリップボードが変わったため停止しました。');
  }
  function value(field) {
    const raw = ax(field, 'AXValue');
    if (raw == null || typeof ObjC.unwrap(raw) !== 'string') return null;
    return clean(textOf(raw));
  }

  if (!editor(app, target)) {
    guard();
    events.keyCode(target.key, {using: target.modifiers});
  }
  let field;
  for (let n = 0; n < 50; n++) {
    delay(0.12);
    if (front().processIdentifier !== pid) break;
    field = editor(app, target);
    if (field && value(field) !== null) break;
  }
  if (!field || value(field) === null)
    throw new Error('チャット入力欄を確認できません。依頼文はコピー済みです。入力欄で⌘Vを押してください。');
  if (value(field) !== '') throw new Error('下書きがあるため貼り付けを中止しました。依頼文はコピー済みです。');
  guard();
  const dest = editor(app, target);
  if (!dest || !$.CFEqual(field, dest) || value(dest) !== '') throw new Error('入力欄が変わったため停止しました。');
  events.keyCode(9, {using: ['command down']}); // ⌘V
  if (match[2] === 'draft') return;
  for (let n = 0; n < 16; n++) {
    delay(0.10);
    const current = editor(app, target);
    if (!current || !$.CFEqual(current, dest)) break;
    if (value(current) !== prompt) continue;
    guard();
    const last = editor(app, target);
    if (!last || !$.CFEqual(last, dest) || value(last) !== prompt) break;
    events.keyCode(36); // Return
    return;
  }
  throw new Error('入力内容を確認できなかったため、Returnは押していません。チャット欄を確認してください。');
}
JXA
