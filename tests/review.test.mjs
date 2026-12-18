import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const browser = read('github-pr-review.user.js');
const runner = read('pr-review-mac.sh').split("<<'JXA'\n")[1].split('\nJXA')[0];
const base = 'https://github.com/demo/project-2/pull/42';
const keys = {claude: 14, chatgpt: 47};
const ids = {claude:'fcoeoabgfenejglbffodgkkbkcdhcgfn',chatgpt:'hehggadaopoacecdllhhajmbjkdcmajg'};

// Run the real userscript with a small DOM and a captured external URL.
function fixture() {
  class Element {
    children = []; style = {}; dataset = {}; events = {};
    append(...items) {
      for (const item of items) {
        if (typeof item === 'object') { item.remove(); item.parentElement = this; }
        this.children.push(item);
      }
    }
    remove() {
      const parent = this.parentElement;
      if (parent) parent.children.splice(parent.children.indexOf(this),1);
      this.parentElement = null;
    }
    get nextElementSibling() { const items = this.parentElement.children; return items[items.indexOf(this)+1]; }
    after(item) {
      item.remove(); const parent = this.parentElement; item.parentElement = parent;
      parent.children.splice(parent.children.indexOf(this)+1,0,item);
    }
    setAttribute() {}
    addEventListener(key, fn) { this.events[key] = fn; }
    querySelector() { return null; }
  }
  const main = new Element(), header = new Element();
  main.append(header);
  let refresh, clipboard, now = 100;
  const location = {pathname:'/x/y/issues/42'};
  runInNewContext(browser, {
    window:new Element(), location, Date:{now:()=>now}, clearTimeout(){},setTimeout(){},
    document:Object.assign(new Element(),{createElement:()=>new Element(),querySelector:s=>s==='main'?main:header}),
    MutationObserver:class { constructor(fn){refresh=fn;} observe(){} },
    requestAnimationFrame:cb=>cb(), GM_setClipboard: text=>{ clipboard=text; }
  });
  assert.equal(main.children.length,1);
  location.pathname='/demo/project-2/pull/42/files';
  refresh();refresh();
  assert.equal(main.children.length,2);
  const bar = main.children[1];
  assert.equal(bar.children.length,3);
  return {main, bar, go(path){location.pathname=path;refresh();},tick(){now+=2000;},click(target,mods={}){
    location.href = null; clipboard = null;
    bar.children[target==='claude'?1:2].events.click({isTrusted:true,preventDefault(){},stopPropagation(){},...mods});
    const uri=location.href ? new URL(location.href) : undefined;
    if (uri) {
      assert.equal(uri.protocol,'shortcuts:'); assert.equal(uri.hostname,'run-shortcut');
      assert.equal(uri.searchParams.get('name'),'PR Review'); assert.equal(uri.searchParams.get('input'),'text');
    }
    return {clipboard,payload:uri?.searchParams.get('text')};
  }};
}

test('SPA, copy, canonical URL, untrusted events and double click',()=>{
  const ui=fixture();
  assert.equal(ui.click('claude',{isTrusted:false}).clipboard,null);
  const copy = ui.click('claude',{shiftKey:true});
  assert.equal(copy.payload,undefined);
  assert.ok(copy.clipboard.startsWith('PRレビュー対象 '+base+'\n'));
  assert.equal(ui.click('chatgpt',{altKey:true}).payload,'chatgpt|draft|'+base);
  assert.equal(ui.click('claude').payload,undefined);
  ui.tick();ui.go('/demo/project-2/pull/8/commits/aabbee');
  assert.equal(ui.click('claude').payload,'claude|send|https://github.com/demo/project-2/pull/8');
  for (const path of ['/x/y/pulls','/x/y/pull/0','/x/y/pull/8a','/x/y/issues/8']) {
    ui.go(path); assert.equal(ui.main.children.length,1);
  }
});

for (const service of Object.keys(keys)) {
  test(service+' / request inline GitHub reviews and threaded replies in every mode',()=>{
    const send = fixture().click(service);
    const draft = fixture().click(service, {altKey:true});
    const copy = fixture().click(service, {shiftKey:true});
    assert.equal(send.payload, service+'|send|'+base);
    assert.equal(draft.payload, service+'|draft|'+base);
    assert.equal(copy.payload, undefined);
    assert.equal(send.clipboard, draft.clipboard);
    assert.equal(send.clipboard, copy.clipboard);
    const text = send.clipboard;
    assert.ok(text.length < 4000);
    assert.match(text, /GitHubに実際に投稿/);
    assert.match(text, /差分行または行範囲に、1件につき1つの行コメント/);
    assert.match(text, /既存スレッド.+そのスレッドに返信/);
    if (service === 'chatgpt') {
      assert.match(text, /Commentを選んでSubmit review/);
      assert.match(text, /Resolve conversation/);
      assert.match(text, /LGTM.+Commentを選んでSubmit review/);
      assert.doesNotMatch(text, /add_repo|gh api|PENDING|Claudeによるレビュー/);
    }
    assert.match(text, /Conversationへの通常コメント.+Approve、Request changes.+禁止/);
    assert.match(text, /新規スレッド数、返信数、各リンク/);
    assert.match(text, /解決数.+LGTM/);
    assert.doesNotMatch(text, /指摘や追記がなければ投稿せず|スレッドの解決はしない/);
    assert.doesNotMatch(text, /このチャットだけに回答|GitHubへの投稿・承認・変更はせず/);
  });

  test(service+' / check pending reviews before any GitHub write instructions',()=>{
    const text = fixture().click(service).clipboard;
    const check = text.indexOf('書き込み前に');
    const publish = text.indexOf('GitHubに実際に投稿');
    assert.ok(check >= 0 && check < publish);
    const guard = text.slice(check, publish);
    assert.match(guard, /未送信のレビューがないか確認/);
    assert.match(guard, /未送信のレビューがある場合は、それを変更・送信せず、投稿もスレッド解決もせずにその旨を報告して終了/);
    assert.match(guard, /未送信のレビューがないと確認できた場合のみ/);
    const submit = service === 'claude' ? 'gh api --method POST' : 'Submit review';
    for (const action of ['新しいレビュースレッドを作成','そのスレッドに返信','LGTM',
      service === 'claude' ? '/resolve ' : 'Resolve conversation',submit]) {
      assert.ok(text.indexOf(action) > publish, action);
    }
  });

  test(service+' / resolve verified fixes and submit a single LGTM for a clean review',()=>{
    const text = fixture().click(service).clipboard;
    assert.match(text,/最新のコード.+すべて解消.+解決/);
    assert.match(text,/古い差分.+判断できない.+解決しない/);
    assert.match(text,/全差分.+指摘.+追記.+なければ.+LGTM.+1件/);
    assert.match(text,/同じコミット.+LGTM.+重複/);
    assert.match(text,/未確認.+LGTM.+投稿しない/);
    assert.match(text,/投稿・解決の直前.+未送信レビュー.+中止/);
    assert.match(text,/指摘.+総評だけで.+禁止/);
  });
}

test('Claude uses the current PR for session access, REST reads, reviews and replies',()=>{
  const ui=fixture();
  ui.click('claude',{shiftKey:true});
  ui.go('/other-owner/lib.v2/pull/17/commits/abc123');
  const {clipboard:text,payload}=ui.click('claude');
  assert.equal(payload,'claude|send|https://github.com/other-owner/lib.v2/pull/17');
  assert.ok(text.startsWith('PRレビュー対象 https://github.com/other-owner/lib.v2/pull/17\n'));
  assert.doesNotMatch(text,/demo|project-2|Submit review/);
  const attach = text.indexOf('add_repo');
  assert.ok(attach >= 0 && attach < text.indexOf('gh api'));
  assert.ok(text.includes('{"owner":"other-owner","repo":"lib.v2","access":"push"}'));
  assert.match(text,/git push.+禁止/);
  assert.match(text,/gh api user --jq \.login/);
  assert.match(text,/gh api --paginate/);
  const endpoint = 'repos/other-owner/lib.v2/pulls/17';
  for (const path of ['/files','/comments','/reviews']) {
    assert.ok(text.slice(0,text.indexOf('PENDING')).includes(endpoint+path),path);
  }
  assert.match(text,/user\.login.+PENDING/);
  assert.ok(text.includes('gh api --method POST '+endpoint+'/reviews --input -'));
  assert.match(text,/event.+COMMENT.+commit_id.+head\.sha.+comments/);
  assert.match(text,/body.+Claudeによるレビュー.+LGTM.+comments.+省略/);
  assert.ok(text.includes('gh api '+endpoint+'/ccr/review_threads'));
  assert.ok(text.includes('gh api --method POST '+endpoint+'/ccr/comments/{親コメントID}/resolve'));
  assert.match(text,/comment_ids.+resolved が false.+先頭の数値ID.+再取得.+resolved が true/);
  assert.doesNotMatch(text,/新規の行コメントがある場合だけ gh api|gh api graphql/);
  assert.ok(text.includes('gh api --method POST '+endpoint+'/comments/{親コメントID}/replies'));
  assert.match(text,/投稿結果が不明.+再送せず/);
});

test('Both review prompts fit the shortcut even with long repository names',()=>{
  for (const service of Object.keys(keys)) {
    const ui=fixture();
    ui.go('/'+'a'.repeat(39)+'/'+'b'.repeat(100)+'/pull/1234567890/files');
    assert.ok(ui.click(service).clipboard.length <= 4000);
  }
});

// Exercise the actual JXA state machine against simulated Chrome tabs, AX elements and keys.
function simulate(provider,opts={}) {
  const {payload,clipboard} = fixture().click(provider,{altKey:opts.draft});
  const sent=[];
  const board={changeCount:1,stringForType:()=>opts.clipboard ?? clipboard};
  let activeURL=opts.url || base+'/files?diff=unified#diff-a', id=10;
  const front={processIdentifier:23,bundleIdentifier:'com.google.Chrome'};
  const field={AXRole:opts.role||'AXTextArea',AXValue:opts.existing||'',
    AXParent:{AXRole:'AXGroup',AXParent:{AXRole:'AXWebArea',AXURL:{absoluteString:opts.panel || 'chrome-extension://'+ids[provider]+'/sidepanel.html'}}}};
  const composer = field.AXParent;
  composer.AXChildren = [field, ...(opts.controls || [])];
  composer.AXParent.AXChildren = [composer, ...(opts.outside || [])];
  let elapsed = 0;
  const app={AXFocusedUIElement:opts.open?field:{AXRole:'AXButton'}};
  const chrome={running:()=>true,windows:[{activeTab:{id:()=>id,url:()=>activeURL}}],activate(){}};
  const events={keyCode(key,mod){
    sent.push(key);
    if (key===keys[provider]) {
      assert.deepEqual(Array.from(mod.using),provider==='claude'?['command down']:['command down','shift down']);
      if (!opts.closed) app.AXFocusedUIElement=field;
      if (opts.tabSwitch) id++;
      if (opts.replaceClipboard) board.changeCount++;
    }
    if (key===9) {
      field.AXValue=opts.edited?'edited':board.stringForType();
      if (opts.blur) app.AXFocusedUIElement={...field};
      if (opts.leave) front.processIdentifier++;
    }
    if (key===36 && !opts.keepText) field.AXValue='';
  }};
  const $=Object.assign(x=>x,{
    NSPasteboard:{generalPasteboard:board},NSWorkspace:{sharedWorkspace:{frontmostApplication:front}},
    AXUIElementCreateApplication:()=>app,CFEqual:(a,b)=>a===b,
    AXUIElementPerformAction(button,action){
      assert.equal(action,'AXPress');
      sent.push(action);
      opts.onPress?.(button,elapsed);
      if (!opts.keepText && !opts.pressError) field.AXValue='';
      return opts.pressError || 0;
    },
    AXUIElementCopyAttributeValue(el,name,ref){if (!(name in el)) return -1;ref[0]=el[name];return 0;}
  });
  const env={$, ObjC:{import(){},unwrap:x=>x,castRefToObject:x=>x},Ref:()=>[],delay(seconds){
    if (!sent.includes(9)) return;
    elapsed += seconds;
    opts.onWait?.({elapsed,field,app,board,front,chrome,composer});
  },
    Application:name=>name==='Google Chrome'?chrome:events};
  let error;
  try {runInNewContext(runner,env);env.run([opts.payload||payload]);}catch(e){error=e;}
  return {sent,error};
}
for (const service of Object.keys(keys)) {
  test(service+' / send',()=>assert.deepEqual(simulate(service),{sent:[keys[service],9,36],error:undefined}));
  test(service+' / draft',()=>assert.deepEqual(simulate(service,{draft:true}),{sent:[keys[service],9],error:undefined}));
  test(service+' / already focused',()=>assert.deepEqual(simulate(service,{open:true}).sent,[9,36]));

  const prefix = 'PRレビュー対象 ' + base + '\n';
  test(service+' / paste 4000-character prompt',()=>{
    const res = simulate(service,{draft:true,clipboard:prefix.padEnd(4000,'x')});
    assert.deepEqual(res,{sent:[keys[service],9],error:undefined});
  });
  test(service+' / stop before any key for 4001-character prompt',()=>{
    const res = simulate(service,{clipboard:prefix.padEnd(4001,'x')});
    assert.match(res.error.message,/4,000文字を超えています/);
    assert.deepEqual(res.sent,[]);
  });
}
test('Claude embedded frame',()=>assert.deepEqual(simulate('claude',{panel:'https://claude.ai/chrome/'}).sent,[14,9,36]));
for (const [reason,options,expected] of [
  ['different PR',{url:base+'0'},[]],['unknown receiver',{payload:'x|send|'+base},[]],
  ['different clipboard',{clipboard:'arbitrary'},[]],['existing draft',{existing:'notes'},[14]],
  ['different extension',{panel:'chrome-extension://'+ids.chatgpt+'/panel'},[14]],
  ['GitHub comment',{panel:base},[14]],['similar hostname',{panel:'https://claude.ai.example.org/'},[14]],
  ['no focus',{closed:true},[14]],['tab changed',{tabSwitch:true},[14]],
  ['clipboard replaced',{replaceClipboard:true},[14]],['edited text',{edited:true},[14,9]],
  ['changed field',{blur:true},[14,9]],['switched app',{leave:true},[14,9]]
]) test('stop / '+reason,()=>{
  const res=simulate('claude',options);assert.ok(res.error);assert.deepEqual(res.sent,expected);
});

const sendButton = (name='送信') => ({AXRole:'AXButton',AXDescription:name,AXEnabled:true});
const pressed = [47,9,'AXPress'];

test('ChatGPT waits for a delayed and then enabled send button in the composer',()=>{
  const button=sendButton('プロンプトを送信する');
  button.AXEnabled=false;
  const toolbar={AXRole:'AXToolbar',AXChildren:[sendButton('音声入力')]};
  const res=simulate('chatgpt',{
    controls:[{AXRole:'AXGroup',AXChildren:[toolbar]}],
    onWait({elapsed}){
      if (elapsed>0.8) toolbar.AXChildren=[button];
      if (elapsed>2.1) button.AXEnabled=true;
    },
    onPress(actual,time){assert.equal(actual,button);assert.ok(time>2.1);}
  });
  assert.deepEqual(res,{sent:pressed,error:undefined});
});
test('ChatGPT ignores unrelated controls and uses only the closest send button',()=>{
  const button={AXRole:'AXButton',AXTitle:'Send message (Enter)',AXEnabled:true};
  const res=simulate('chatgpt',{
    open:true,panel:'https://chatgpt.com/',outside:[sendButton()],
    controls:[sendButton('Stop generating'),{AXRole:'AXWebArea',AXChildren:[sendButton()]},button],
    onPress(actual){assert.equal(actual,button);}
  });
  assert.deepEqual(res,{sent:[9,'AXPress'],error:undefined});
});
test('ChatGPT uses a single delayed Return if the button is not exposed',()=>{
  let waited=0;
  const res=simulate('chatgpt',{
    controls:[sendButton('音声モード')],outside:[sendButton()],
    onWait({elapsed,field}){if (field.AXValue) waited=elapsed;}
  });
  assert.deepEqual(res,{sent:[47,9,36],error:undefined});
  assert.ok(waited>=1.4);
});
test('ChatGPT draft mode and Claude never press the ChatGPT send button',()=>{
  const controls=[sendButton()];
  assert.deepEqual(simulate('chatgpt',{controls,draft:true}),{sent:[47,9],error:undefined});
  assert.deepEqual(simulate('claude',{controls}),{sent:[14,9,36],error:undefined});
});
test('ChatGPT does not press a button that changed to a different action during the final check',()=>{
  let reads=0;
  const button={...sendButton(),get AXDescription(){return ++reads===1?'送信':'生成を停止';}};
  const res=simulate('chatgpt',{controls:[button]});
  assert.ok(res.error);
  assert.deepEqual(res.sent,[47,9]);
});
for (const [reason,opts] of [
  ['disabled',{controls:[{...sendButton(),AXEnabled:false}]}],
  ['ambiguous',{controls:[sendButton(),sendButton()]}],
  ['disappeared',{onWait({elapsed,composer}){if (elapsed>0.6) composer.AXChildren=[];},
    controls:[{...sendButton(),AXEnabled:false}]}],
  ['input edited',{onWait({field}){field.AXValue='edited';}}],
  ['focus changed',{blur:true}],
  ['clipboard changed',{onWait({board}){board.changeCount++;}}],
  ['PR changed',{onWait({chrome}){chrome.windows[0].activeTab.url=()=>base+'0';}}],
  ['Chrome no longer frontmost',{leave:true}]
]) test('ChatGPT cancels before sending if '+reason,()=>{
  const res=simulate('chatgpt',{controls:[sendButton()],...opts});
  assert.ok(res.error);
  assert.deepEqual(res.sent,[47,9]);
});
for (const [reason,opts,expected] of [
  ['button action failed',{controls:[sendButton()],pressError:-25204},pressed],
  ['text remained after click',{controls:[sendButton()],keepText:true},pressed],
  ['text remained after Return',{keepText:true},[47,9,36]]
]) test('ChatGPT reports uncertainty without a second submit when '+reason,()=>{
  const res=simulate('chatgpt',opts);
  assert.match(res.error.message,/再送/);
  assert.deepEqual(res.sent,expected);
});
