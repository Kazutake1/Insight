const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

function setupPersistGuard(options={}){
  const calls=[],alerts=[];
  let errorHandler=null;
  const context={
    allStores:{current:'a',stores:{a:{name:'A'}}},
    persist(){calls.push(['legacy']);},
    InsightStorage:{
      persistCurrent:options.writer||((value)=>{calls.push(['storage',value]);return true;})
    },
    alert:message=>alerts.push(String(message)),
    addEventListener:(type,handler)=>{if(type==='error')errorHandler=handler;},
    Error,Array,Object,String,console
  };
  context.window=context;
  context.globalThis=context;
  vm.createContext(context);
  vm.runInContext(read('insight_persist_guard_v1.js'),context);
  return {context,calls,alerts,getErrorHandler:()=>errorHandler};
}

test('共通保存処理はruntime guardから共有保存層へ委譲する',()=>{
  const {context,calls}=setupPersistGuard();
  assert.equal(context.persist.__insightPersistGuard,true);
  assert.equal(typeof context.persist.__insightOriginal,'function');
  assert.equal(context.persist(),true);
  assert.equal(calls.length,1);
  assert.equal(calls[0][0],'storage');
  assert.equal(calls[0][1],context.allStores);
});

test('runtime persist guardは旧persistを実行せず共有writerだけを使用する',()=>{
  const {context,calls}=setupPersistGuard();
  context.persist();
  assert.equal(calls.some(call=>call[0]==='legacy'),false);
  assert.equal(calls.filter(call=>call[0]==='storage').length,1);
});

test('共通保存処理は失敗時に成功扱いせずInsightPersistErrorを通知する',()=>{
  const quota=new Error('quota');
  const {context,alerts,getErrorHandler}=setupPersistGuard({writer:()=>{throw quota;}});
  assert.throws(()=>context.persist(),error=>error&&error.name==='InsightPersistError'&&error.cause===quota);
  assert.match(alerts[0],/保存結果を確認できないため/);
  assert.match(alerts[0],/追加編集・再保存は控えてください/);
  assert.match(alerts[0],/入力内容を控えてからInsightを手動で再読み込み/);
  assert.doesNotMatch(alerts[0],/現在の変更は保存されていません/);
  const handler=getErrorHandler();
  assert.equal(typeof handler,'function');
  let prevented=false;
  handler({error:{name:'InsightPersistError'},preventDefault:()=>{prevented=true;}});
  assert.equal(prevented,true);
});

test('FICTIONAL 保存後例外で保存済みを未保存と断定せず手動再確認を案内する',()=>{
  const fault=new Error('FICTIONAL postcommit failure');
  let saved=null;
  const {context,alerts,calls}=setupPersistGuard({writer:value=>{
    saved=JSON.stringify(value); // FICTIONAL saved bytes exist before the exception.
    throw fault;
  }});
  assert.throws(()=>context.persist(),error=>error&&error.name==='InsightPersistError'&&error.cause===fault);
  assert.equal(JSON.parse(saved).stores.a.name,'A');
  assert.equal(calls.some(call=>call[0]==='legacy'),false);
  assert.equal(alerts.length,1);
  assert.match(alerts[0],/保存結果を確認できないため/);
  assert.match(alerts[0],/追加編集・再保存は控えてください/);
  assert.match(alerts[0],/入力内容を控えてからInsightを手動で再読み込み/);
  assert.doesNotMatch(alerts[0],/保存されていません|保存できませんでした/);
});

test('競合・復元停止エラーは具体的な既存メッセージを変えない',()=>{
  for(const name of ['InsightStorageConflictError','InsightStorageRestoreHoldError']){
    const cause=new Error('FICTIONAL distinct protection guidance');
    cause.name=name;
    const {context,alerts}=setupPersistGuard({writer:()=>{throw cause;}});
    assert.throws(()=>context.persist(),error=>error&&error.name==='InsightPersistError'&&error.cause===cause);
    assert.deepEqual(alerts,['FICTIONAL distinct protection guidance']);
  }
});

test('共有Storageが利用できない場合も旧persistへ戻らず失敗を明示する',()=>{
  const {context,alerts}=setupPersistGuard();
  context.InsightStorage=null;
  assert.throws(()=>context.persist(),error=>error&&error.name==='InsightPersistError');
  assert.match(alerts[0],/データの保存処理でエラーが発生しました/);
});

test('セール実績の内容はHTMLではなく文字列として描画する',()=>{
  const source=fs.readFileSync(path.join(root,'insight_sale_results_v1.js'),'utf8');
  const start=source.indexOf('function renderList(data)');
  const end=source.indexOf('function render()',start);
  assert.ok(start>=0&&end>start,'セール実績一覧の描画処理が存在すること');
  const render=source.slice(start,end);
  assert.match(source,/function el\(tag,text,cls\)\{[^}]*node\.textContent=text/);
  assert.match(render,/occurrence\.summary/);
  assert.match(render,/var td=el\('td',String\(value\)\)/);
  assert.doesNotMatch(render,/innerHTML=[^;]*occurrence\.summary/);
});

test('天気地点名はHTMLとして解釈せず文字列として描画する',()=>{
  const source=fs.readFileSync(path.join(root,'insight_weather_location_v1.js'),'utf8');
  const malicious='<img src=x onerror="globalThis.__weatherXss=1">';
  const createdTags=[];
  let weatherButton=null;
  const menu={
    children:[],style:{},
    appendChild(node){this.children.push(node);},
    insertBefore(node,ref){const i=this.children.indexOf(ref);this.children.splice(i<0?this.children.length:i,0,node);}
  };
  const document={
    getElementById(id){
      if(id==='storeMenu')return menu;
      if(id==='weatherLocationMenuItem')return weatherButton;
      return null;
    },
    createElement(tag){
      createdTags.push(tag);
      const node={
        tagName:tag,children:[],style:{},
        appendChild(child){this.children.push(child);},
        set innerHTML(_value){assert.fail('天気地点名の描画にinnerHTMLを使用しないこと');}
      };
      if(tag==='button')weatherButton=node;
      return node;
    },
    createTextNode(value){return {nodeType:3,textContent:String(value)};}
  };
  const context={document,store:{weatherLocation:{label:malicious}},showStoreMenu:()=>{},console};
  vm.createContext(context);
  vm.runInContext(source,context);
  context.showStoreMenu();
  assert.deepEqual(createdTags,['button','span']);
  assert.equal(menu.children[0],weatherButton);
  assert.equal(weatherButton.children[1].textContent,' 天気地点：'+malicious);
  assert.equal(context.__weatherXss,undefined);
});

test('Index.htmlは必要先だけを許可するCSPを定義する',()=>{
  const index=fs.readFileSync(path.join(root,'Index.html'),'utf8');
  const match=index.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  assert.ok(match,'Content-Security-Policyが定義されていること');
  const policy=match[1];
  [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "connect-src 'self' https://geocoding-api.open-meteo.com https://api.open-meteo.com https://historical-forecast-api.open-meteo.com https://archive-api.open-meteo.com https://www.jma.go.jp",
    "img-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-src 'none'",
    "worker-src 'self'",
    "manifest-src 'self' blob:",
    "upgrade-insecure-requests"
  ].forEach(directive=>assert.ok(policy.includes(directive),'CSPに '+directive+' が含まれること'));
  assert.equal(policy.split(';').map(x=>x.trim()).find(x=>x.startsWith('script-src ')),"script-src 'self'");
  assert.doesNotMatch(policy,/'unsafe-eval'/);
  assert.doesNotMatch(policy,/script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(policy,/https:\/\/unpkg\.com/,'unused CDN must not be allowlisted');
  assert.doesNotMatch(policy,/style-src[^;]*'unsafe-inline'/);
  assert.ok(index.indexOf('Content-Security-Policy')<index.indexOf('insight_shell_boot_v1.js'),'CSPは外部スクリプトより前に定義すること');
});

test('shell loaderの読み込み失敗表示はinline styleを生成しない',()=>{
  const loader=read('insight_shell_loader_v1.js');
  const shellCss=read('insight_shell_v1.css');
  assert.match(loader,/box\.className='insight-load-failure'/);
  assert.match(loader,/small\.textContent=String\(/);
  assert.doesNotMatch(loader,/function fail\(e\)[\s\S]*?document\.body\.innerHTML/);
  assert.doesNotMatch(loader,/function fail\(e\).*style=/);
  assert.match(shellCss,/\.insight-load-failure\{[^}]*padding:24px[^}]*color:#b42318[^}]*\}/);
});


test('shell loaderの異常メッセージはHTMLとして実行・解釈されない',()=>{
  const loader=read('insight_shell_loader_v1.js');
  const malicious='<img src=x onerror="globalThis.__injected=1">';
  let reloads=0,click;
  const created=[],appended=[];
  const document={
    createElement(tag){
      created.push(tag);
      return {
        tagName:tag,children:[],className:'',textContent:'',
        addEventListener(type,fn){assert.equal(type,'click');click=fn;},
        appendChild(node){this.children.push(node);},setAttribute(){}
      };
    },
    createTextNode(value){return {nodeType:3,textContent:String(value)};},
    body:{
      replaceChildren(node){appended.splice(0,appended.length,node);},
      set innerHTML(_){assert.fail('失敗表示にinnerHTMLを使用しないこと');}
    }
  };
  function FakeError(){this.message=malicious;}
  const context={document,Chart:undefined,Error:FakeError,String,location:{reload(){reloads++;}}};
  vm.runInNewContext(loader,context,{timeout:1000});
  assert.deepEqual(created,['div','br','small','button']);
  assert.equal(appended[0].children[3].textContent,'再読み込み');
  assert.equal(reloads,0);
  click();
  assert.equal(reloads,1);
  assert.equal(appended.length,1);
  assert.equal(appended[0].className,'insight-load-failure');
  assert.equal(appended[0].children[0].textContent,'Insightの読み込みに失敗しました。');
  assert.equal(appended[0].children[1].tagName,'br');
  assert.equal(appended[0].children[2].tagName,'small');
  assert.equal(appended[0].children[2].textContent,malicious);
  assert.equal(context.__injected,undefined);
});

test('販売数入力は不正値の保存と同じページの再読込を防ぐ',()=>{
  const source=fs.readFileSync(path.join(root,'insight_sales_count_v1.js'),'utf8');
  assert.match(source,/querySelector\('#pageSalesCount input:invalid'\)/);
  assert.match(source,/invalid\.reportValidity\(\)/);
  assert.match(source,/if\(currentNav==='salesCounts'\)return/);
});

test('カテゴリー保存後も選択中カテゴリーの未保存入力を保持する',()=>{
  const source=fs.readFileSync(path.join(root,'insight_sales_count_v1.js'),'utf8');
  const start=source.indexOf("saveButton.onclick=function()",source.indexOf("function manageCategories"));
  const end=source.indexOf("d.addEventListener('close'",start);
  assert.ok(start>=0&&end>start);
  const handler=source.slice(start,end);
  assert.match(handler,/if\(nextCategoryId!==previousCategoryId\)readMonth\(\)/);
  assert.doesNotMatch(handler,/state\.(?:draft|wasteDraft|wasteTouched)\s*=/);
  assert.match(handler,/if\(nextCategoryId===previousCategoryId\)setDirty\(wasDirty\)/);
  assert.match(handler,/未保存の変更があります/);
});

test('バックアップ復元は実在日と有効なカテゴリーマスターを検査する',()=>{
  const source=fs.readFileSync(path.join(root,'insight_backup_guard_v1.js'),'utf8');
  assert.match(source,/function validSalesCountDate/);
  assert.match(source,/categories\.length/);
  assert.match(source,/categories\.some\(function\(c\)/);
  assert.match(source,/!validSalesCountDate\(date\)/);
  assert.match(source,/InsightStorage\.migrateSnapshot\(next\)/);
  assert.match(source,/CURRENT_SCHEMA_VERSION/);
});

test('通常バックアップは日時・店舗数・対象年度を持つv2形式で保存する',()=>{
  const source=fs.readFileSync(path.join(root,'insight_backup_guard_v1.js'),'utf8');
  assert.match(source,/BACKUP_FORMAT="InsightBackup",BACKUP_FORMAT_VERSION=2/);
  assert.match(source,/createdAt:now\.toISOString\(\)/);
  assert.match(source,/storeCount:stores\.length/);
  assert.match(source,/years:backupYears\(snapshot\)/);
  assert.match(source,/stores:stores/);
  assert.match(source,/data:snapshot/);
  assert.match(source,/Insight_/);
});

test('暗号化バックアップ入口は旧guardの直接再代入を前後とも拒否する',()=>{
  const core=fs.readFileSync(path.join(root,'insight_payload_core_v1.js'),'utf8');
  const oldGuard=fs.readFileSync(path.join(root,'tests','fixtures','cache-main-90e','insight_backup_guard_v1.js'),'utf8');
  const start=core.indexOf('(function installBackupEntrypoints(root){');
  const end=core.indexOf('})(window);',start)+11;
  assert.ok(start>=0&&end>start);
  const alerts=[];
  const context={isSecureContext:true,crypto:{subtle:{}},
    InsightBackupCryptoV1:{encrypt(){},decrypt(){}},
    InsightBackupPasswordV1:{request(){},confirmSaved(){}},InsightStorage:{},
    alert:message=>alerts.push(String(message))};
  context.window=context;vm.createContext(context);vm.runInContext(core.slice(start,end),context);
  const backupDescriptor=Object.getOwnPropertyDescriptor(context,'backupData');
  const restoreDescriptor=Object.getOwnPropertyDescriptor(context,'restoreData');
  assert.equal(backupDescriptor.configurable,false);assert.equal(restoreDescriptor.configurable,false);
  vm.runInContext('backupData=function(){throw new Error("old plaintext")}; restoreData=function(){throw new Error("old restore")}; backupData();',context);
  assert.match(alerts.pop(),/初期化が完了していません/);
  const calls=[];
  assert.equal(context.InsightBackupEntrypointsV1.register({version:1,
    backup(){calls.push('encrypted-backup');},restore(){calls.push('guarded-restore');}}),true);
  context.backupData();context.restoreData({target:{value:'selected'}});
  assert.deepEqual(calls,['encrypted-backup','guarded-restore']);
  vm.runInContext('backupData=function(){throw new Error("late old plaintext")}; restoreData=function(){throw new Error("late old restore")};',context);
  context.backupData();context.restoreData({target:{value:'selected'}});
  assert.deepEqual(calls,['encrypted-backup','guarded-restore','encrypted-backup','guarded-restore']);
  assert.equal(context.InsightBackupEntrypointsV1.register({version:1,backup(){},restore(){}}),false);

  const oldFirst={alert:message=>alerts.push(String(message))};oldFirst.window=oldFirst;
  vm.createContext(oldFirst);vm.runInContext(oldGuard,oldFirst);
  const plaintextEntry=oldFirst.backupData;
  Object.assign(oldFirst,{isSecureContext:true,crypto:{subtle:{}},
    InsightBackupCryptoV1:{encrypt(){},decrypt(){}},InsightBackupPasswordV1:{request(){},confirmSaved(){}},InsightStorage:{}});
  vm.runInContext(core.slice(start,end),oldFirst);
  assert.notEqual(oldFirst.backupData,plaintextEntry);
  assert.equal(Object.getOwnPropertyDescriptor(oldFirst,'backupData').configurable,false);
  oldFirst.backupData();assert.match(alerts.pop(),/初期化が完了していません/);
});

test('旧core fallbackはnonconfigurable writable関数をnon-writable fail-closed値へ固定する',()=>{
  const source=fs.readFileSync(path.join(root,'insight_backup_guard_v1.js'),'utf8');
  assert.match(source,/Object\.getOwnPropertyDescriptor\(window,name\)/);
  assert.match(source,/Object\.defineProperty\(window,name,\{value:safe,writable:false\}\)/);
  assert.match(source,/descriptor\.configurable===false&&window\[name\]===safe/);
  assert.doesNotMatch(source,/catch\(_\)\{window\.(?:backupData|restoreData)=/);
  assert.match(source,/event\.stopImmediatePropagation\(\)/);
  assert.match(source,/document\.body\.replaceChildren\(\)/);
});

test('復元前検査はデータ健全性を確認し重大エラーを保存前に拒否する',()=>{
  const source=fs.readFileSync(path.join(root,'insight_backup_guard_v1.js'),'utf8');
  assert.match(source,/InsightDataHealth\.check\(snapshot\)/);
  assert.match(source,/if\(report\.counts\.errors\)/);
  assert.ok(source.indexOf('runRestorePreflight(newAll)')<source.indexOf('InsightStorage.writeSnapshot(newAll)'));
  assert.match(source,/バックアップ日時：/);
  assert.match(source,/店舗数：/);
  assert.match(source,/対象年度：/);
  assert.match(source,/復元前検査：/);
});

test('新旧バックアップ形式を復元対象として維持する',()=>{
  const source=fs.readFileSync(path.join(root,'insight_backup_guard_v1.js'),'utf8');
  assert.match(source,/Object\.prototype\.hasOwnProperty\.call\(raw,"backupInfo"\)/);
  assert.match(source,/return \{data:raw,info:null,legacy:true\}/);
  assert.match(source,/Array\.isArray\(raw\.years\)&&isPlainObject\(raw\.data\)/);
});

test('復元直前に現在データをv2形式で自動退避してから上書きする',()=>{
  const source=fs.readFileSync(path.join(root,'insight_backup_guard_v1.js'),'utf8');
  assert.match(source,/async function createPreRestoreBackup\(operation,state\)/);
  assert.match(source,/Insight_pre_/);
  assert.match(source,/backupType="preRestore"/);
  assert.match(source,/preRestoreMemorySnapshot=snapshot/);
  assert.ok(source.indexOf('await createPreRestoreBackup(operation,state)')<source.indexOf('InsightStorage.writeSnapshot(newAll)'));
  assert.match(source,/復元直前バックアップを作成できないため、復元を中止しました/);
});

test('復元後は保存済みデータを読み戻して健全性と内容一致を確認する',()=>{
  const source=fs.readFileSync(path.join(root,'insight_backup_guard_v1.js'),'utf8');
  assert.match(source,/function runRestorePostflight\(snapshot\)/);
  assert.match(source,/function verifyRestoredSnapshot\(expected\)/);
  assert.match(source,/InsightStorage\.readSnapshot\(\)/);
  assert.match(source,/復元後検査で保存内容が復元対象と一致しませんでした/);
  assert.ok(source.indexOf('InsightStorage.writeSnapshot(newAll)')<source.indexOf('verifyRestoredSnapshot(newAll)'));
  assert.ok(source.indexOf('verifyRestoredSnapshot(newAll)')<source.indexOf('allStores=newAll'));
});

test('復元後検査失敗時は復元前メモリデータへ自動ロールバックする',()=>{
  const source=fs.readFileSync(path.join(root,'insight_backup_guard_v1.js'),'utf8');
  assert.match(source,/function rollbackPreRestoreSnapshot\(\)/);
  assert.match(source,/InsightStorage\.writeSnapshot\(preRestoreMemorySnapshot\)/);
  assert.match(source,/復元前の状態へ自動で戻しました/);
  assert.match(source,/自動復旧にも失敗しました/);
  assert.match(source,/Insight_pre_\.\.\.json/);
});

test('設定ページから復元した場合は復元後も設定ページを維持する',()=>{
  const source=fs.readFileSync(path.join(root,'insight_backup_guard_v1.js'),'utf8');
  assert.match(source,/currentNav==='settings'/);
  assert.match(source,/InsightSettings\.open/);
});

test('販売数入力を開いたままバックアップ復元しても復元後データを再読込する',()=>{
  const sales=fs.readFileSync(path.join(root,'insight_sales_count_v1.js'),'utf8');
  const backup=fs.readFileSync(path.join(root,'insight_backup_guard_v1.js'),'utf8');
  assert.match(sales,/function reloadFromStore\(\)/);
  assert.match(sales,/model\.reloadFromStore=reloadFromStore/);
  assert.match(sales,/if\(!selectedCategory\(\)\|\|selectedCategory\(\)\.hidden\)state\.categoryId=/);
  assert.match(backup,/InsightSalesCount\.reloadFromStore/);
  assert.doesNotMatch(backup,/currentNav==='salesCounts'\)gotoNav\('salesCounts'\)/);
});

test('バックアップ復元後も共有年月を復元先店舗の年度構成へ整合させる',()=>{
  const source=fs.readFileSync(path.join(root,'insight_backup_guard_v1.js'),'utf8');
  assert.match(source,/InsightPagePeriodSync\.reconcileCurrentStore/);
});

test('復元の保存前エラーは容量不足と決めつけず元の原因を通知する',()=>{
  const source=fs.readFileSync(path.join(root,'insight_backup_guard_v1.js'),'utf8');
  assert.match(source,/if\(!writeCompleted\)\{/);
  assert.match(source,/postErr\.name==="QuotaExceededError"/);
  assert.match(source,/throw postErr;/);
  assert.doesNotMatch(source,/if\(!writeCompleted\)throw new Error\("保存容量が不足しているため復元できません"\)/);
});

test('復元確定後の画面更新エラーは保存成功を伝えて再読込を促す',()=>{
  const source=fs.readFileSync(path.join(root,'insight_backup_guard_v1.js'),'utf8');
  assert.ok(source.includes("reader.onload=async function(ev){if(++restoreLoadCount>1||readerPhase!=='pending'||restoreFileReaderActive!==reader){markRestoreObservationFault();return;}readerPhase='processing';var restoreCommitted=false"));
  assert.ok(source.indexOf('verifiedRestore=verifyRestoredSnapshot(newAll)')<source.indexOf('restoreCommitted=true'));
  assert.ok(source.indexOf('restoreCommitted=true')<source.indexOf('allStores=newAll'));
  assert.match(source,/復元したデータは保存されています。Insightを再読み込み/);
  assert.match(source,/もう一度復元する必要はありません/);
  assert.match(source,/現在のデータは変更されていません/);
});
