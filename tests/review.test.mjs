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
    assert.match(text, /Commentを選んでSubmit review/);
    assert.match(text, /未送信のレビューがある場合は、それを変更・送信せず、何も投稿せずにその旨を報告/);
    assert.match(text, /Conversationへの通常コメント.+Approve、Request changes.+禁止/);
    assert.match(text, /新規スレッド数、返信数、各リンク/);
    assert.match(text, /指摘や追記がなければ投稿せず/);
    assert.doesNotMatch(text, /このチャットだけに回答|GitHubへの投稿・承認・変更はせず/);
  });
}

// Exercise the actual JXA state machine against simulated Chrome tabs, AX elements and keys.
function simulate(provider,opts={}) {
  const {payload,clipboard} = fixture().click(provider,{altKey:opts.draft});
  const sent=[];
  const board={changeCount:1,stringForType:()=>opts.clipboard ?? clipboard};
  let activeURL=opts.url || base+'/files?diff=unified#diff-a', id=10;
  const front={processIdentifier:23,bundleIdentifier:'com.google.Chrome'};
  const field={AXRole:opts.role||'AXTextArea',AXValue:opts.existing||'',
    AXParent:{AXRole:'AXGroup',AXParent:{AXRole:'AXWebArea',AXURL:{absoluteString:opts.panel || 'chrome-extension://'+ids[provider]+'/sidepanel.html'}}}};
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
  }};
  const $=Object.assign(x=>x,{
    NSPasteboard:{generalPasteboard:board},NSWorkspace:{sharedWorkspace:{frontmostApplication:front}},
    AXUIElementCreateApplication:()=>app,CFEqual:(a,b)=>a===b,
    AXUIElementCopyAttributeValue(el,name,ref){if (!(name in el)) return -1;ref[0]=el[name];return 0;}
  });
  const env={$, ObjC:{import(){},unwrap:x=>x,castRefToObject:x=>x},Ref:()=>[],delay(){},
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
