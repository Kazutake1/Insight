(function(){
var validationOnly=typeof document!=="undefined"&&document.currentScript?.dataset?.insightRecoveryModel==="true";
var BACKUP_FORMAT="InsightBackup",BACKUP_FORMAT_VERSION=2;
var ENCRYPTED_FILE_LIMIT=36*1024*1024;
if(validationOnly){
  window.InsightMigrationBackupV1=Object.freeze({readRestoreCandidate:readRestoreCandidate,verify:verifyMigrationBackup});
  return;
}
var entrypoints=window.InsightBackupEntrypointsV1;
if(!entrypoints||entrypoints.version!==1||typeof entrypoints.register!=="function"){
  // A new guard paired with an old core must fail closed as well.  This is a
  // defensive cache-mix fallback; the normal path is owned by the new core.
  function unavailableBackup(){alert("バックアップ機能を安全に初期化できませんでした。再読み込みしてください。平文では保存しません。");}
  function unavailableRestore(e){if(e&&e.target)e.target.value="";alert("復元機能を安全に初期化できませんでした。現在のデータは変更されていません。再読み込みしてください。");}
  function lockLegacyEntry(name,safe){
    try{
      var descriptor=Object.getOwnPropertyDescriptor(window,name);
      if(!descriptor||descriptor.configurable){
        Object.defineProperty(window,name,{configurable:false,enumerable:true,get:function(){return safe;},set:function(){}});
      }else if(Object.prototype.hasOwnProperty.call(descriptor,"value")&&descriptor.writable){
        // Classic-script top-level functions in the deployed old core are
        // non-configurable but writable. ECMAScript still permits replacing
        // their value while changing writable from true to false.
        Object.defineProperty(window,name,{value:safe,writable:false});
      }
      descriptor=Object.getOwnPropertyDescriptor(window,name);
      return !!descriptor&&descriptor.configurable===false&&window[name]===safe&&
        (Object.prototype.hasOwnProperty.call(descriptor,"value")?descriptor.writable===false:typeof descriptor.set==="function");
    }catch(_){return false;}
  }
  var backupLocked=lockLegacyEntry("backupData",unavailableBackup);
  var restoreLocked=lockLegacyEntry("restoreData",unavailableRestore);
  if(!backupLocked||!restoreLocked){
    // A non-configurable/non-writable foreign value cannot be replaced by
    // JavaScript. Remove user operation paths and show a terminal reload state
    // rather than continue with an unverifiable backup/restore entry point.
    try{
      ["click","change"].forEach(function(type){document.addEventListener(type,function(event){
        var target=event&&event.target;
        if(target&&(target.id==="backupBtn"||target.id==="restoreBtn"||target.id==="restoreFile")){
          event.preventDefault();event.stopImmediatePropagation();
        }
      },true);});
      function showFailure(){
        document.body.replaceChildren();var box=document.createElement("div");box.className="insight-load-failure";
        box.textContent="バックアップ・復元機能を安全に初期化できませんでした。Insightを再読み込みしてください。";
        document.body.appendChild(box);
      }
      if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",showFailure,{once:true});
      else showFailure();
    }catch(_){}
  }
  return;
}
function isPlainObject(v){return !!v&&typeof v==="object"&&!Array.isArray(v);}
function validYear(v){return /^\d{4}$/.test(String(v));}
function nonNegativeNumber(v,label){if(v===undefined||v===null||v==="")return 0;var n=Number(v);if(!Number.isFinite(n)||n<0)throw new Error(label+" が不正です");return n;}
function expectedDays(year,monthIndex){
  var y=Number(year);if(monthIndex===1&&y%4===0&&(y%100!==0||y%400===0))return 29;
  return (validationOnly?window.InsightDataHealth.monthLengths:DAYS_IN_MONTH)[monthIndex];
}
function validSalesCountDate(value){var match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);if(!match)return false;var year=Number(match[1]),month=Number(match[2]),day=Number(match[3]),date=new Date(Date.UTC(year,month-1,day));return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day;}
function validationError(message){var error=new Error(message);error.name="InsightBackupValidationError";return error;}
function currentStorageKey(){try{if(typeof SK!=="undefined"&&SK)return String(SK);}catch(_){}return "insight_v11";}
function sameStrings(a,b){if(!Array.isArray(a)||!Array.isArray(b))return false;var x=a.map(String).slice().sort(),y=b.map(String).slice().sort();return x.length===y.length&&x.every(function(v,i){return v===y[i];});}
function backupYears(snapshot){
  var set=new Set();
  Object.keys(snapshot.stores||{}).forEach(function(id){var st=snapshot.stores[id];if(st&&Array.isArray(st.years))st.years.forEach(function(y){if(validYear(y))set.add(String(y));});});
  return Array.from(set).sort();
}
function backupStoreInfo(snapshot){
  return Object.keys(snapshot.stores||{}).map(function(id){var st=snapshot.stores[id]||{};return {id:id,name:String(st.name||id),years:Array.isArray(st.years)?st.years.map(String).filter(validYear).sort():[]};});
}
function buildBackupInfo(snapshot,now){
  var stores=backupStoreInfo(snapshot);
  return {
    format:BACKUP_FORMAT,
    formatVersion:BACKUP_FORMAT_VERSION,
    createdAt:now.toISOString(),
    storageKey:currentStorageKey(),
    schemaVersion:snapshot.schemaVersion,
    buildId:window.__INSIGHT_SHELL_VERSION__||"",
    storeCount:stores.length,
    currentStoreId:snapshot.current,
    years:backupYears(snapshot),
    stores:stores
  };
}
function buildBackupEnvelope(snapshot,now,preRestore){
  var info=buildBackupInfo(snapshot,now);
  if(preRestore)info.backupType="preRestore";
  return {backupInfo:info,data:snapshot};
}
function measureBackupCapacity(snapshot,adopted){
  var codec=window.InsightBackupCryptoV1;
  var data=window.InsightStorage.migrateSnapshot(snapshot),now=new Date();
  if(!isPlainObject(data.stores)||Array.isArray(data.stores)||typeof data.current!=='string'||
     !Object.hasOwn(data.stores,data.current)||!isPlainObject(data.stores[data.current]))
    throw validationError('店舗データを確認できません。');
  var bytes=codec.plaintextBytes(buildBackupEnvelope(data,now));
  if(!adopted&&shouldCreatePreRestoreBackup()){
    bytes=Math.max(bytes,codec.plaintextBytes(buildBackupEnvelope(data,now,true)));
  }
  var limit=codec.maxPlaintextBytes;
  return {bytes:bytes,limit:limit};
}
window.InsightBackupCapacityV1=Object.freeze({measure:measureBackupCapacity});
function parseBackupEnvelope(raw){
  if(isPlainObject(raw)&&Object.prototype.hasOwnProperty.call(raw,"backupInfo")){
    if(!isPlainObject(raw.backupInfo)||!isPlainObject(raw.data))throw validationError("バックアップ情報またはデータ本体が不正です。");
    return {data:raw.data,info:raw.backupInfo,legacy:false};
  }
  return {data:raw,info:null,legacy:true};
}
function validateBackupInfo(info,snapshot){
  if(info.format!==BACKUP_FORMAT||Number(info.formatVersion)!==BACKUP_FORMAT_VERSION)throw validationError("このバックアップ形式には対応していません。");
  if(typeof info.createdAt!=="string"||!Number.isFinite(Date.parse(info.createdAt)))throw validationError("バックアップ日時が不正です。");
  if(info.storageKey!==undefined&&typeof info.storageKey!=="string")throw validationError("保存領域情報が不正です。");
  if(info.buildId!==undefined&&typeof info.buildId!=="string")throw validationError("ビルド情報が不正です。");
  if(Number(info.schemaVersion)!==Number(snapshot.schemaVersion))throw validationError("バックアップ情報とデータ形式のバージョンが一致しません。");
  var actualStores=backupStoreInfo(snapshot),actualIds=actualStores.map(function(item){return item.id;});
  if(!Number.isSafeInteger(Number(info.storeCount))||Number(info.storeCount)!==actualStores.length)throw validationError("バックアップ情報の店舗数がデータ本体と一致しません。");
  if(!Array.isArray(info.stores)||info.stores.length!==actualStores.length)throw validationError("バックアップ情報の店舗一覧がデータ本体と一致しません。");
  var metaIds=[];
  info.stores.forEach(function(item){
    if(!isPlainObject(item)||typeof item.id!=="string"||!item.id||typeof item.name!=="string"||!Array.isArray(item.years))throw validationError("バックアップ情報の店舗内容が不正です。");
    var actual=actualStores.find(function(store){return store.id===item.id;});
    if(!actual||actual.name!==item.name||!sameStrings(item.years,actual.years))throw validationError("バックアップ情報の店舗・年度がデータ本体と一致しません。");
    metaIds.push(item.id);
  });
  if(!sameStrings(metaIds,actualIds))throw validationError("バックアップ情報の店舗識別情報が一致しません。");
  if(!Array.isArray(info.years)||info.years.some(function(y){return !validYear(y);})||!sameStrings(info.years,backupYears(snapshot)))throw validationError("バックアップ情報の対象年度がデータ本体と一致しません。");
  if(typeof info.currentStoreId!=="string"||info.currentStoreId!==snapshot.current)throw validationError("バックアップ情報の現在店舗がデータ本体と一致しません。");
}
function runRestorePreflight(snapshot){
  if(!window.InsightDataHealth||typeof window.InsightDataHealth.check!=="function")throw validationError("データ状態確認機能を初期化できませんでした。");
  var report=window.InsightDataHealth.check(snapshot);
  if(!report||!report.counts)throw validationError("復元前検査を完了できませんでした。");
  if(report.counts.errors){
    var details=(report.issues||[]).filter(function(item){return item.severity==="error";}).slice(0,5).map(function(item){return "・"+item.message;}).join("\n");
    throw validationError("復元前検査で重大な問題が"+report.counts.errors+"件見つかりました。"+(details?"\n"+details:""));
  }
  return report;
}
// Advisory only: UTF-16 value sizes are not browser quota or free space.
// Never probe capacity with writes, retain serialized values, or log contents.
function restoreCapacityEstimate(snapshot){
  var result={candidateUnits:null,currentUnits:null,relatedUnits:null};
  try{result.candidateUnits=window.InsightStorage.serialize(snapshot).length;}catch(_){}
  try{
    var storage=window.localStorage,key=currentStorageKey();
    var current=storage.getItem(key);
    result.currentUnits=current===null?0:current.length;
    var total=0;
    if(!Number.isSafeInteger(storage.length)||typeof storage.key!=="function")return result;
    for(var i=0;i<storage.length;i++){
      var name=storage.key(i);
      if(name!==key&&typeof name==='string'&&name.indexOf('insight_')===0){
        var value=storage.getItem(name);
        if(value!==null)total+=value.length;
      }
    }
    result.relatedUnits=total;
  }catch(_){} // Incomplete reads remain unknown; they never authorize a write.
  return result;
}
function restoreCapacitySummary(snapshot){
  var estimate=restoreCapacityEstimate(snapshot);
  function size(units){return units===null?'確認できません':(units*2/1048576).toFixed(2)+' MiB';}
  return '\n\n保存量の概算（文字数×2バイト）\n復元後：'+size(estimate.candidateUnits)+
    ' ／ 現在：'+size(estimate.currentUnits)+'\nその他のInsight保存値：'+size(estimate.relatedUnits)+
    '\n端末の空き容量・保存可能量ではありません。キー名や端末差を含まない参考値です。容量不足で復元できない場合があります。';
}
function restoreSummary(fileName,info,snapshot,report,includeSafetyBackup){
  var created="記録なし（従来形式）";
  if(info&&typeof info.createdAt==="string"){try{created=new Date(info.createdAt).toLocaleString("ja-JP");}catch(_){}}
  var years=backupYears(snapshot);
  var checkText=report.counts.warnings?"注意 "+report.counts.warnings+"件（重大 0件）":"正常";
  var message=fileName+"\n\nバックアップ日時："+created+"\n店舗数："+Object.keys(snapshot.stores).length+"\n対象年度："+(years.length?years.join(" / "):"なし")+"\n復元前検査："+checkText;
  if(report.counts.warnings){
    var warnings=(report.issues||[]).filter(function(item){return item.severity==="warning";}).slice(0,3).map(function(item){return "・"+item.message;}).join("\n");
    if(warnings)message+="\n\n注意事項\n"+warnings;
  }
  if(countWasteRecords(allStores)>0){message+=countWasteRecords(snapshot)===0?"\n\n注意：このバックアップに廃棄数データはありません。復元すると現在の廃棄数は失われます。":"\n\n注意：現在の廃棄数もバックアップの値に置き換わります。";}
  message+=restoreCapacitySummary(snapshot);
  return message+(includeSafetyBackup?"":"\n\n復元直前の安全バックアップは作成しません。復元に失敗した場合、元の状態に戻せなくなる可能性があります。")+"\n\n現在の全データは上書きされます。復元しますか？";
}


var preRestoreMemorySnapshot=null;
function shouldCreatePreRestoreBackup(){
  var option=document.getElementById("insightRestoreSafetyBackup");
  return !!(option&&option.checked===true);
}
// A single FileReader may own the restore path at a time; no snapshot/schema changes.
var restoreFileReaderActive=null;
var backupOperationActive=false;
var PLAIN_FILE_LIMIT=20*1024*1024;
var DOWNLOAD_KEY='insight_backup_download_v1',CONFIRMED_KEY='insight_backup_confirmed_v1';
function cryptoCodec(){
  if(!window.isSecureContext||!window.crypto||!window.crypto.subtle||!window.InsightBackupCryptoV1||!window.InsightBackupPasswordV1)
    throw new Error('暗号化には安全なHTTPS環境とWebCryptoが必要です。平文では保存しません。');
  return window.InsightBackupCryptoV1;
}
function captureBackupState(){
  var storage=window.InsightStorage;
  if(!storage)throw new Error('保存機能を初期化できませんでした');
  // Compare raw saved bytes without acknowledging another tab or invoking the
  // restore readback/postflight path during the asynchronous preparation.
  return {live:storage.serialize(allStores),saved:window.localStorage
    ?window.localStorage.getItem(currentStorageKey()):storage.serialize(allStores)};
}
function assertBackupState(state){
  var current=captureBackupState();
  if(current.live!==state.live||current.saved!==state.saved){
    var error=new Error('処理中にデータが変更されたため中止しました。現在の内容を確認し、もう一度お試しください。');
    error.name='InsightBackupStateChanged';throw error;
  }
}
function cancelledBackup(){var error=new Error('キャンセルしました。');error.name='InsightBackupCancelled';return error;}
function ensureBackupContinuing(operation,state){
  if(operation.cancelled)throw cancelledBackup();
  assertBackupState(state);
}
function backupBusy(message,operation){window.InsightBackupPasswordV1.busy(message,function(){operation.cancelled=true;},operation.settingsBackup);}
function beginBackupDownload(kind){
  var bytes=new Uint8Array(16);window.crypto.getRandomValues(bytes);
  var id=Array.from(bytes,function(n){return n.toString(16).padStart(2,'0');}).join('');
  var record={version:1,id:id,startedAt:Date.now(),kind:kind};
  var raw=JSON.stringify(record);
  window.InsightStorage.writeMetadata(DOWNLOAD_KEY,raw);
  if(typeof updateBackupDaysLabel==='function')updateBackupDaysLabel();
  var confirmed=false;
  return function(){
    if(confirmed)return;
    // Never confirm a file from a newer download in a different tab.
    if(window.localStorage.getItem(DOWNLOAD_KEY)!==raw)throw new Error('別のバックアップ処理が開始されたため、確認を記録しませんでした。');
    record.confirmedAt=Date.now();record.confirmation='user';
    window.InsightStorage.writeMetadata(CONFIRMED_KEY,JSON.stringify(record));
    confirmed=true;
    if(typeof updateBackupDaysLabel==='function')updateBackupDaysLabel();
  };
}
async function confirmBackupDownload(filename,kind,operation,state){
  var recordConfirmation=beginBackupDownload(kind);
  if(await window.InsightBackupPasswordV1.confirmSaved({filename:filename,kind:kind,settingsBackup:operation.settingsBackup})!==true)throw cancelledBackup();
  ensureBackupContinuing(operation,state);
  recordConfirmation();
}
async function backupPassword(title,confirmPassword,operation){
  cryptoCodec();
  var password=await window.InsightBackupPasswordV1.request({title:title,confirm:confirmPassword,settingsBackup:operation.settingsBackup});
  if(password===null||operation.cancelled)throw cancelledBackup();
  return password;
}

/* The registered operation begins at the confirmed restore write, not at
 * file selection/reading or preflight. It neither authorizes data use nor
 * changes the backup, rollback, or UI control flow. */
var restoreObserver=null,restoreObserverFault=false,restoreObserverActive=0,restoreInitClosed=false;
var restoreScope='confirmed-backup-restore-write-and-sync-ui-only';
function restoreObservationStatus(){
  if(restoreObserverFault)return Object.freeze({scope:restoreScope,state:'HELD',activeCount:null,epoch:null});
  if(!restoreObserver)return Object.freeze({scope:restoreScope,state:'UNAVAILABLE',activeCount:null,epoch:null});
  try{
    var s=restoreObserver.status();
    if(!s||s.scope!=='registered-operations-only'||
       ['IDLE_OBSERVED','ACTIVE','HELD'].indexOf(s.state)<0||
       !Number.isSafeInteger(s.activeCount)||s.activeCount<0||
       !Number.isSafeInteger(s.epoch)||s.epoch<1||
       s.activeCount<restoreObserverActive||
       (s.state==='IDLE_OBSERVED'&&s.activeCount!==0)||
       (s.state==='ACTIVE'&&s.activeCount===0)||
       (restoreObserverActive>0&&s.state!=='ACTIVE'&&s.state!=='HELD'))
      throw new Error('invalid restore observer status');
    return Object.freeze({scope:restoreScope,state:s.state,activeCount:s.activeCount,epoch:s.epoch});
  }catch(_){markRestoreObservationFault();return Object.freeze({scope:restoreScope,state:'HELD',activeCount:null,epoch:null});}
}
function markRestoreObservationFault(){
  restoreObserverFault=true;
  try{if(restoreObserver)restoreObserver.invalidate();}catch(_){}
}
function initRestoreObservation(){
  if(restoreObserver||restoreObserverFault||restoreInitClosed)return;
  try{
    var factory=window.InsightOperationObserverV0&&window.InsightOperationObserverV0.createOperationObserver;
    if(typeof factory!=='function')return;
    var candidate=factory();
    if(!candidate||['initialize','begin','end','invalidate','status'].some(function(k){return typeof candidate[k]!=='function';})||
       candidate.initialize()!==true){markRestoreObservationFault();return;}
    restoreObserver=candidate;
    if(restoreObservationStatus().state!=='IDLE_OBSERVED')markRestoreObservationFault();
  }catch(_){markRestoreObservationFault();}
}
function beginRestoreObservation(){
  initRestoreObservation();
  // No factory discovered after a previously unobserved write may assert IDLE.
  restoreInitClosed=true;
  if(!restoreObserver||restoreObserverFault)return null;
  try{
    var token=restoreObserver.begin('confirmed_backup_restore');
    if(!token||typeof token!=='object'||restoreObserverActive>=Number.MAX_SAFE_INTEGER){
      markRestoreObservationFault();return null;
    }
    restoreObserverActive++;
    if(restoreObservationStatus().state!=='ACTIVE')markRestoreObservationFault();
    return {observer:restoreObserver,token:token};
  }catch(_){markRestoreObservationFault();return null;}
}
function finishRestoreObservation(ticket,outcome){
  if(!ticket)return;
  try{if(ticket.observer.end(ticket.token,outcome)!==true)markRestoreObservationFault();}
  catch(_){markRestoreObservationFault();}
  restoreObserverActive--;
  if(!restoreObserverFault)restoreObservationStatus();
}
window.InsightRestoreOperationObserverV0=Object.freeze({getStatus:function(){
  return restoreObservationStatus();
}});

function backupStamp(now){
  var pad=function(n){return String(n).padStart(2,"0");};
  return pad(now.getFullYear()%100)+pad(now.getMonth()+1)+pad(now.getDate())+"_"+pad(now.getHours())+pad(now.getMinutes());
}
function downloadBackupPayload(payload,filename,container=document.body){
  var blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
  if(blob.size>ENCRYPTED_FILE_LIMIT)throw new Error('暗号化バックアップのサイズが大きすぎます。');
  var url=URL.createObjectURL(blob),a=document.createElement("a");
  try{
    a.href=url;a.download=filename;container.appendChild(a);a.click();
  }finally{
    if(a.parentNode)a.remove();
    setTimeout(function(){URL.revokeObjectURL(url);},1000);
  }
  return filename;
}
async function createPreRestoreBackup(operation,state){
  if(!window.InsightStorage)throw new Error("保存機能を初期化できませんでした");
  var now=new Date(),snapshot=window.InsightStorage.migrateSnapshot(allStores);
  var payload=buildBackupEnvelope(snapshot,now,true);
  var filename="Insight_pre_"+backupStamp(now)+".json";
  var password=await backupPassword('復元直前の安全バックアップ用パスワード',true,operation);
  var encrypted;
  try{
    backupBusy('復元直前の安全バックアップを暗号化中',operation);
    encrypted=await cryptoCodec().encrypt(payload,password);
  }finally{password=null;}
  ensureBackupContinuing(operation,state);
  downloadBackupPayload(encrypted,filename);
  await confirmBackupDownload(filename,'preRestore',operation,state);
  preRestoreMemorySnapshot=snapshot;
  return {snapshot:snapshot,filename:filename};
}

function normalizeSalesCount(next){
  if(next.salesCountManagement===undefined)next.salesCountManagement={version:1,categories:[{id:"cat_onigiri",name:"おにぎり",hidden:false,aliases:[]},{id:"cat_sandwich",name:"サンドイッチ",hidden:false,aliases:[]},{id:"cat_noodles",name:"麺類",hidden:false,aliases:[]}]};
  if(!isPlainObject(next.salesCountManagement)||next.salesCountManagement.version!==1||!Array.isArray(next.salesCountManagement.categories)||!next.salesCountManagement.categories.length||!next.salesCountManagement.categories.some(function(c){return isPlainObject(c)&&c.hidden===false;}))throw new Error("販売数カテゴリーマスターが不正です");
  var ids=new Set(),names=new Set(),labels=new Set();next.salesCountManagement.categories.forEach(function(c){if(!isPlainObject(c)||typeof c.id!=="string"||!c.id||ids.has(c.id)||typeof c.name!=="string"||!c.name.trim()||names.has(c.name)||typeof c.hidden!=="boolean"||!Array.isArray(c.aliases)||c.aliases.some(function(a){return typeof a!=="string"||!a.trim();}))throw new Error("販売数カテゴリーが不正です");var values=[c.name].concat(c.aliases);if(values.some(function(v){return labels.has(v);}))throw new Error("販売数カテゴリーの名称履歴が重複しています");values.forEach(function(v){labels.add(v);});ids.add(c.id);names.add(c.name);});
  Object.keys(next.stores).forEach(function(storeId){var st=next.stores[storeId];if(st.salesCounts===undefined)st.salesCounts={};if(!isPlainObject(st.salesCounts))throw new Error("販売数データが不正です");Object.keys(st.salesCounts).forEach(function(date){if(!validSalesCountDate(date)||!isPlainObject(st.salesCounts[date]))throw new Error("販売数の日付データが不正です");Object.keys(st.salesCounts[date]).forEach(function(categoryId){if(!ids.has(categoryId))throw new Error("販売数カテゴリーの識別番号が不正です");var r=st.salesCounts[date][categoryId];if(!isPlainObject(r)||!Array.isArray(r.trips)||r.trips.length!==3)throw new Error("販売数の便データが不正です");r.trips.forEach(function(t){if(!isPlainObject(t))throw new Error("販売数の便データが不正です");["delivery","sales"].forEach(function(k){var v=t[k];if(v!==null&&(!Number.isSafeInteger(v)||v<0))throw new Error("販売数の入力値が不正です");});});});});});
}
function validateWasteCountBackup(next){
  var ids=new Set(next.salesCountManagement.categories.map(function(category){return category.id;}));
  Object.keys(next.stores).forEach(function(storeId){
    var waste=next.stores[storeId].wasteCounts;
    if(waste===undefined)return;
    if(!isPlainObject(waste))throw new Error("廃棄数データの保存形式が不正です");
    Object.keys(waste).forEach(function(date){
      if(!validSalesCountDate(date)||!isPlainObject(waste[date]))throw new Error("廃棄数の日付データが不正です");
      Object.keys(waste[date]).forEach(function(categoryId){
        if(!ids.has(categoryId))throw new Error("廃棄数カテゴリーの識別番号が不正です");
        var record=waste[date][categoryId];
        if(!isPlainObject(record)||!Array.isArray(record.trips)||record.trips.length!==3||
          record.trips.some(function(value){return value!==null&&(!Number.isSafeInteger(value)||value<0);}))
          throw new Error("廃棄数の便データが不正です");
      });
    });
  });
}
function countWasteRecords(snapshot){
  var count=0;
  Object.keys(snapshot&&snapshot.stores||{}).forEach(function(storeId){
    var waste=snapshot.stores[storeId].wasteCounts||{};
    Object.keys(waste).forEach(function(date){count+=Object.keys(waste[date]||{}).length;});
  });
  return count;
}
function normalizeBackup(raw){
  // Before the app opens, the standalone recovery page has no live store or legacy UI.
  var months=validationOnly?window.InsightDataHealth.monthNames:MONTHS;
  var wasteCategories=validationOnly
    ?["米飯","調理パン","麺類・その他","デリカテッセン","スイーツ","FF","その他デイリー","パン・ペストリー"]:HAIKI_CATS;
  var next;if(isPlainObject(raw)&&isPlainObject(raw.stores)&&typeof raw.current==="string"){next=raw;}else if(!validationOnly&&isPlainObject(raw)&&Array.isArray(raw.years)&&isPlainObject(raw.data)){next=migrateOldData(raw);}else{throw new Error("バックアップ形式が正しくありません");}
  if(!window.InsightStorage)throw new Error("保存機能を初期化できませんでした");
  next=window.InsightStorage.migrateSnapshot(next);
  if(next.schemaVersion!==window.InsightStorage.CURRENT_SCHEMA_VERSION)throw new Error("バックアップのデータ形式に対応していません");
  if(!isPlainObject(next.stores)||Object.keys(next.stores).length===0)throw new Error("店舗データがありません");
  if(typeof next.current!=="string"||!next.current||!next.stores[next.current])throw new Error("現在店舗の情報が不正です");
  Object.keys(next.stores).forEach(function(id){
    var st=next.stores[id];if(!isPlainObject(st))throw new Error("店舗データが不正です");
    if(typeof st.name!=="string"||!st.name.trim())throw new Error("店舗名が不正です");
    if(!Array.isArray(st.years)||st.years.length===0)throw new Error("年度データがありません");
    var years=st.years.map(function(y){return String(y);});
    if(years.some(function(y){return !validYear(y);})||new Set(years).size!==years.length)throw new Error("年度情報が不正です");
    st.years=years;if(!isPlainObject(st.data))throw new Error("日別データが不正です");
    years.forEach(function(y){
      var yd=st.data[y];if(!isPlainObject(yd))throw new Error(y+"年のデータがありません");
      months.forEach(function(m,mi){
        var rows=yd[m];if(!Array.isArray(rows)||rows.length!==expectedDays(y,mi))throw new Error(y+"年"+m+"の日別データ件数が不正です");
        rows.forEach(function(row,ri){
          if(!isPlainObject(row))throw new Error(y+"年"+m+(ri+1)+"日のデータが不正です");
          if(row.d!==undefined&&Number(row.d)!==ri+1)throw new Error(y+"年"+m+(ri+1)+"日の日付情報が不正です");row.d=String(ri+1);
          ["売上","客数","買上点数","廃棄金額"].forEach(function(k){row[k]=nonNegativeNumber(row[k],k);});
          if(row.haiki===undefined){row.haiki=Object.fromEntries(wasteCategories.map(function(category){return [category,0];}));}else{if(!isPlainObject(row.haiki))throw new Error("廃棄内訳が不正です");wasteCategories.forEach(function(c){row.haiki[c]=nonNegativeNumber(row.haiki[c],c);});}
          if(row.weather===undefined)row.weather="";else if(typeof row.weather!=="string")throw new Error("天気データが不正です");
          if(row.storeMemo!==undefined&&typeof row.storeMemo!=="string")throw new Error("店舗メモが不正です");
          if(row.stockout!==undefined&&["なし","少ない","多い"].indexOf(row.stockout)<0)throw new Error("欠品データが不正です");
        });
      });
    });
    if(st.monthlyOps!==undefined){
      if(!isPlainObject(st.monthlyOps))throw new Error("月次データが不正です");
      Object.keys(st.monthlyOps).forEach(function(y){if(!validYear(y)||!isPlainObject(st.monthlyOps[y]))throw new Error("月次年度データが不正です");Object.keys(st.monthlyOps[y]).forEach(function(m){if(months.indexOf(m)<0||!isPlainObject(st.monthlyOps[y][m]))throw new Error("月次データが不正です");var op=st.monthlyOps[y][m];op.laborCostYen=nonNegativeNumber(op.laborCostYen,"人件費");op.grossMarginRate=nonNegativeNumber(op.grossMarginRate,"粗利率");if(op.grossMarginRate>100)throw new Error("粗利率が不正です");});});
    }
    if(st.haikibudget!==undefined){if(!isPlainObject(st.haikibudget)||!isPlainObject(st.haikibudget.cats))throw new Error("廃棄予算が不正です");st.haikibudget.total=nonNegativeNumber(st.haikibudget.total,"廃棄予算");wasteCategories.forEach(function(c){st.haikibudget.cats[c]=nonNegativeNumber(st.haikibudget.cats[c],c+"予算");});}
    if(st.weatherLocation!==undefined){
      var wl=st.weatherLocation;
      if(!isPlainObject(wl)||typeof wl.name!=="string"||!wl.name.trim())throw new Error("天気地点設定が不正です");
      var lat=Number(wl.latitude),lon=Number(wl.longitude);
      if(!Number.isFinite(lat)||lat<-90||lat>90||!Number.isFinite(lon)||lon<-180||lon>180)throw new Error("天気地点の座標が不正です");
      wl.latitude=lat;wl.longitude=lon;
      if(wl.label!==undefined&&typeof wl.label!=="string")throw new Error("天気地点名が不正です");
      if(wl.timezone!==undefined&&typeof wl.timezone!=="string")throw new Error("天気地点のタイムゾーンが不正です");
    }
  });
  if(next.sharedWeather!==undefined){if(!isPlainObject(next.sharedWeather))throw new Error("共有天気データが不正です");Object.keys(next.sharedWeather).forEach(function(k){if(typeof next.sharedWeather[k]!=="string")throw new Error("共有天気データが不正です");});}
  normalizeSalesCount(next);
  validateWasteCountBackup(next);
  if(window.InsightEvents)window.InsightEvents.validate(next);
  else if(next.eventManagement!==undefined||Object.keys(next.stores).some(function(id){return next.stores[id].events!==undefined;}))throw new Error("店舗イベント機能の読み込み後に復元してください");
  return next;
}
function runRestorePostflight(snapshot){
  if(!window.InsightDataHealth||typeof window.InsightDataHealth.check!=="function")throw validationError("データ状態確認機能を初期化できませんでした。");
  var report=window.InsightDataHealth.check(snapshot);
  if(!report||!report.counts)throw validationError("復元後検査を完了できませんでした。");
  if(report.counts.errors){
    var details=(report.issues||[]).filter(function(item){return item.severity==="error";}).slice(0,5).map(function(item){return "・"+item.message;}).join("\n");
    throw validationError("復元後検査で重大な問題が"+report.counts.errors+"件見つかりました。"+(details?"\n"+details:""));
  }
  return report;
}
function verifyRestoredSnapshot(expected){
  if(!window.InsightStorage||typeof window.InsightStorage.readSnapshot!=="function")throw validationError("保存済みデータを読み戻せませんでした。");
  var persisted=window.InsightStorage.readSnapshot();
  var normalized=normalizeBackup(persisted);
  var report=runRestorePostflight(normalized);
  if(window.InsightStorage.serialize(normalized)!==window.InsightStorage.serialize(expected))throw validationError("復元後検査で保存内容が復元対象と一致しませんでした。");
  return {snapshot:normalized,report:report};
}
function classifyInterruptedRestoreWrite(expected,previous){
  // Read-only diagnosis: never retry, rollback, or acknowledge a write here.
  // A matching snapshot does not establish writer provenance or atomicity.
  try{
    if(!window.InsightStorage||typeof window.InsightStorage.readSnapshot!=="function"||
       typeof window.InsightStorage.serialize!=="function")return "uncertain";
    var saved=window.InsightStorage.serialize(window.InsightStorage.readSnapshot());
    var expectedBytes=window.InsightStorage.serialize(expected);
    var previousBytes=previous?window.InsightStorage.serialize(previous):null;
    if(saved===expectedBytes)return previousBytes===expectedBytes?"uncertain":"target-observed";
    if(previousBytes!==null&&saved===previousBytes)return "previous-observed";
  }catch(_){}
  return "uncertain";
}
function holdRestoreSnapshotWrites(){
  // Only an uncertain restored snapshot may set the latch; observer HELD alone never does.
  try{
    if(window.InsightStorage&&typeof window.InsightStorage.holdSnapshotWrites==='function')
      return window.InsightStorage.holdSnapshotWrites()===true;
  }catch(err){console.warn('Restore write hold failed:',err);}
  console.warn('Restore write hold unavailable; stop editing and reload manually.');
  return false;
}
function rollbackPreRestoreSnapshot(){
  if(!preRestoreMemorySnapshot)throw new Error("復元前データがメモリにありません。");
  if(!window.InsightStorage||typeof window.InsightStorage.readSnapshot!=="function")throw new Error("保存済みデータを読み戻せません。");
  window.InsightStorage.writeSnapshot(preRestoreMemorySnapshot);
  var restored=window.InsightStorage.readSnapshot();
  if(window.InsightStorage.serialize(restored)!==window.InsightStorage.serialize(preRestoreMemorySnapshot))throw new Error("復元前データの再保存結果が一致しません。");
  return restored;
}
async function downloadConfirmedBackup(snapshot,title,filename,operation,state,now){
  var payload=buildBackupEnvelope(snapshot,now);
  var password=await backupPassword(title,true,operation);
  var encrypted;
  try{
    backupBusy('バックアップを暗号化中',operation);
    encrypted=await cryptoCodec().encrypt(payload,password);
  }finally{password=null;}
  ensureBackupContinuing(operation,state);
  downloadBackupPayload(encrypted,filename);
  await confirmBackupDownload(filename,'normal',operation,state);
}
async function encryptedBackupData(){
  if(backupOperationActive||restoreFileReaderActive){alert('別のバックアップ・復元処理が進行中です。');return;}
  backupOperationActive=true;
  var operation={cancelled:false,settingsBackup:true};
  try{
    cryptoCodec();
    var state=captureBackupState();
    var snapshot=window.InsightStorage.migrateSnapshot(allStores),now=new Date();
    await downloadConfirmedBackup(snapshot,'バックアップ用パスワード','Insight_'+backupStamp(now)+'.json',operation,state,now);
    showToast("📥 保存したファイルの確認を記録しました（ご本人の申告）","#15803d","#f0fdf4");
  }catch(err){
    if(err&&err.name==='InsightBackupCancelled')return;
    alert("バックアップ処理を完了できませんでした。\n"+String(err&&err.message?err.message:err));
  }finally{backupOperationActive=false;if(window.InsightBackupPasswordV1)window.InsightBackupPasswordV1.close();}
}
function assertMigrationReady(raw){
  if(backupOperationActive||restoreFileReaderActive)
    throw new Error('別のバックアップ・復元処理が進行中です。');
  var weather=window.InsightWeatherTemperatureAuto,location=window.InsightWeatherLocation;
  var bulk=window.InsightWeatherBulk?.getWeatherBulkOperationStatus();
  if(typeof window.hasPendingCSVImport!=='function'||typeof weather?.hasPendingFetch!=='function'||
     typeof location?.hasPendingSearch!=='function'||!bulk)
    throw new Error('処理中の操作を確認できないため、移行を中止しました。');
  if(window.hasPendingCSVImport()||weather.hasPendingFetch()||location.hasPendingSearch()||
     bulk.state==='ACTIVE'||bulk.state==='HELD'||window.InsightStorage.snapshotWritesHeld()||
     document.querySelector('dialog[open],#modalBg.show,#budgetModalBg.show,#ayInput,#storeMenu.is-open')){
    throw new Error('編集中または処理中の操作があるため、移行を中止しました。');
  }
  var quick=window.InsightQuickDateNavV1,salesCount=window.InsightSalesCount,dayInput=window.InsightInputDayNav;
  if(typeof quick?.hasUnsavedInput!=='function'||typeof salesCount?.hasUnsavedInput!=='function'||
     typeof dayInput?.hasUnsavedInput!=='function')
    throw new Error('未保存の入力を確認できないため、移行を中止しました。');
  var state=captureBackupState();
  if(quick.hasUnsavedInput()||salesCount.hasUnsavedInput()||dayInput.hasUnsavedInput()||
     state.saved!==raw||state.live!==window.InsightStorage.serialize(JSON.parse(raw))){
    throw new Error('未保存の入力または保存データの変更があるため、移行を中止しました。');
  }
}
// The isolated migration draft is the only caller. Use the exact captured
// source as input to the existing backup schema migration and confirmation UI.
async function confirmMigrationBackup(raw){
  assertMigrationReady(raw);
  backupOperationActive=true;
  var operation={cancelled:false};
  try{
    cryptoCodec();
    var state=captureBackupState();
    var snapshot=window.InsightStorage.migrateSnapshot(JSON.parse(raw)),now=new Date();
    await downloadConfirmedBackup(snapshot,'移行前バックアップ用パスワード','Insight_'+backupStamp(now)+'.json',operation,state,now);
    return true;
  }catch(err){
    if(err&&err.name==='InsightBackupCancelled')return false;
    throw err;
  }finally{backupOperationActive=false;if(window.InsightBackupPasswordV1)window.InsightBackupPasswordV1.close();}
}
function encryptedRestoreData(e){
  var file=e.target.files[0];if(!file)return;
  if(restoreFileReaderActive||backupOperationActive){
    // A normal backup owns the UI, but is outside the restore observer's
    // scope. Only a conflicting restore reader invalidates that observer.
    if(restoreFileReaderActive)markRestoreObservationFault();
    alert('別のバックアップ復元処理が進行中です。完了後にもう一度お試しください。');
    e.target.value='';return;
  }
  if(file.size>ENCRYPTED_FILE_LIMIT){alert("バックアップファイルが大きすぎます。\n暗号化形式は36MiB、平文JSONは20MiB以下にしてください。");e.target.value="";return;}
  var state;
  try{state=captureBackupState();}catch(_){alert('現在の保存内容を確認できないため復元を開始できません。');e.target.value='';return;}
  var operation={cancelled:false};
  var reader=new FileReader(),restoreLoadCount=0,readerPhase='pending';restoreFileReaderActive=reader;reader.onload=async function(ev){if(++restoreLoadCount>1||readerPhase!=='pending'||restoreFileReaderActive!==reader){markRestoreObservationFault();return;}readerPhase='processing';var restoreCommitted=false,restoreTicket=null,restoreOutcome='unknown',restoreWriteCheck=null,password=null,safetyBackupCreated=false;try{try{
    var parsed=JSON.parse(ev.target.result);
    // Any encryption-shaped input must authenticate; never reinterpret a broken
    // or unknown encrypted envelope as a legacy plaintext snapshot.
    var encrypted=isPlainObject(parsed)&&(['format','kdf','cipher','ciphertext'].some(function(key){return Object.prototype.hasOwnProperty.call(parsed,key);}));
    if(encrypted){
      password=await backupPassword('復元ファイルのパスワード',false,operation);
      backupBusy('バックアップを復号中',operation);
      try{parsed=await cryptoCodec().decrypt(parsed,password);}finally{password=null;}
    }else{
      if(file.size>PLAIN_FILE_LIMIT)throw validationError('平文JSONは20MiB以下にしてください。');
    }
    ensureBackupContinuing(operation,state);
    var envelope=parseBackupEnvelope(parsed),newAll=normalizeBackup(envelope.data);
    if(envelope.info)validateBackupInfo(envelope.info,newAll);
    var preflight=runRestorePreflight(newAll);
    var safetyBackupSelected=shouldCreatePreRestoreBackup();
    if(!confirm((encrypted?'':'このファイルは暗号化されていない平文JSONです。\n\n')+restoreSummary(file.name,envelope.info,newAll,preflight,safetyBackupSelected))){e.target.value="";return;}
    // Keep a private rollback snapshot even when the optional file export is skipped.
    preRestoreMemorySnapshot=window.InsightStorage.migrateSnapshot(allStores);
    if(safetyBackupSelected){
      try{await createPreRestoreBackup(operation,state);safetyBackupCreated=true;}catch(safetyErr){if(safetyErr&&['InsightBackupCancelled','InsightBackupStateChanged'].indexOf(safetyErr.name)>=0)throw safetyErr;throw new Error("復元直前バックアップを作成できないため、復元を中止しました。 "+String(safetyErr&&safetyErr.message?safetyErr.message:safetyErr));}
    }
    ensureBackupContinuing(operation,state);
    var verifiedRestore=null,writeCompleted=false,writeAttempted=false;
    try{
      if(!window.InsightStorage)throw new Error("保存機能を初期化できませんでした");
      restoreTicket=beginRestoreObservation();
      writeAttempted=true;
      window.InsightStorage.writeSnapshot(newAll);writeCompleted=true;
      verifiedRestore=verifyRestoredSnapshot(newAll);
    }catch(postErr){
      if(!writeCompleted){
        if(writeAttempted)restoreWriteCheck=classifyInterruptedRestoreWrite(newAll,preRestoreMemorySnapshot);
        if(writeAttempted&&(restoreWriteCheck==='target-observed'||restoreWriteCheck==='uncertain'))holdRestoreSnapshotWrites();
        if(postErr&&postErr.name==="QuotaExceededError")throw new Error("保存容量が不足しているため復元できません");
        throw postErr;
      }
      try{
        rollbackPreRestoreSnapshot();
        preRestoreMemorySnapshot=null;
        alert("復元後の整合性確認に失敗したため、復元前の状態へ自動で戻しました。\n\n"+String(postErr&&postErr.message?postErr.message:postErr)+"\n\n"+(safetyBackupCreated?"復元直前バックアップのダウンロード処理は開始済みです。保存先を確認してください。":"復元直前の安全バックアップは作成していません。")+"");
      }catch(rollbackErr){
        holdRestoreSnapshotWrites();
        alert("重大なエラー：復元後の整合性確認に失敗し、自動復旧にも失敗しました。\n\n"+String(postErr&&postErr.message?postErr.message:postErr)+"\n\n自動復旧エラー："+String(rollbackErr&&rollbackErr.message?rollbackErr.message:rollbackErr)+"\n\n"+(safetyBackupCreated?"復元直前バックアップ Insight_pre_...json を保管してください。":"復元直前の安全バックアップは作成していません。復元前の状態に戻せない可能性があります。手元の既存バックアップを確認してください。")+"\n\n追加の編集・保存や、この画面での再復元は行わないでください。\nInsightを手動で再読み込みし、保存内容を確認してください。\n"+(safetyBackupCreated?"その後、必要な場合のみ保管したバックアップから復元してください。":"その後、必要な場合のみ手元の既存バックアップからの復元を検討してください。")+"");
      }
      e.target.value="";return;
    }
    newAll=verifiedRestore.snapshot;preRestoreMemorySnapshot=null;
    // Persisted data has passed readback and health checks. UI failures cannot undo it.
    restoreCommitted=true;
    allStores=newAll;store=allStores.stores[allStores.current];baseYear=store.years[store.years.length-1];cmpYear=store.years.length>1?store.years[store.years.length-2]:null;editYear={sales:baseYear,kyaku:baseYear,haiki:baseYear};editMonth={sales:todayFY().month,kyaku:todayFY().month,haiki:todayFY().month};renderStoreSel();if(currentNav==='salesCounts'){if(window.InsightSalesCount&&typeof window.InsightSalesCount.reloadFromStore==="function")window.InsightSalesCount.reloadFromStore();else gotoNav('salesCounts');}else if(currentNav==='settings'){if(window.InsightSettings&&typeof window.InsightSettings.open==="function")window.InsightSettings.open();}else if(currentNav===1)refreshDash();else if(currentNav>1)initInputPage(["","","sales","kyaku","haiki"][currentNav]);else initQuickPage();if(window.InsightPagePeriodSync&&typeof window.InsightPagePeriodSync.reconcileCurrentStore==="function")window.InsightPagePeriodSync.reconcileCurrentStore();if(window.InsightDataHealth&&typeof window.InsightDataHealth.refresh==="function")window.InsightDataHealth.refresh();updateMissingBadge();showToast("📤 データを復元しました（整合性確認済み）","#1d4ed8","#eff6ff");restoreOutcome="completed";
  }catch(err){
    if(err&&err.name==='InsightBackupCancelled')return;
    if(err&&err.name==='InsightBackupStateChanged'){alert(err.message+'\nこの復元による書き込みは行っていません。');return;}
    var detail=String(err&&err.message?err.message:err);
    alert(restoreCommitted
      ?"バックアップの保存と整合性確認は完了しましたが、画面の更新に失敗しました。\n"+detail+"\n\n復元したデータは保存されています。Insightを再読み込みして表示を更新してください。もう一度復元する必要はありません。"
      :restoreWriteCheck==="target-observed"
      ?"復元処理は途中で失敗しましたが、保存領域に復元対象と一致するデータが確認されました。\n"+detail+"\n\n保存後の整合性確認・画面更新は完了していません。追加の編集・保存や再復元は行わず、"+(safetyBackupCreated?"復元直前バックアップを保管してから":"復元直前の安全バックアップは作成していません。手元の既存バックアップを確認してから")+"Insightを再読み込みし、表示内容を確認してください。"
      :restoreWriteCheck==="uncertain"
      ?"バックアップ復元中にエラーが発生し、現在の保存状態を確認できませんでした。\n"+detail+"\n\n追加の編集・保存や再復元は行わず、"+(safetyBackupCreated?"復元直前バックアップを保管してから":"復元直前の安全バックアップは作成していません。手元の既存バックアップを確認してから")+"Insightを再読み込みし、保存内容を確認してください。"
      :"バックアップを復元できませんでした。\n"+detail+"\n\n現在のデータは変更されていません。");
  }e.target.value="";}finally{
    // This private clone is used only by the synchronous rollback above.
    // After an uncertain/failed rollback, the sticky write hold and the
    // encrypted safety download remain; recovery requires a manual reload.
    // Retaining a second plaintext clone here provides no recovery API.
    password=null;preRestoreMemorySnapshot=null;e.target.value='';
    try{if(window.InsightBackupPasswordV1)window.InsightBackupPasswordV1.close();}catch(_){markRestoreObservationFault();}
    readerPhase='finished';
    finishRestoreObservation(restoreTicket,restoreOutcome);
    if(restoreFileReaderActive===reader)restoreFileReaderActive=null;
  }};reader.onerror=function(){
    markRestoreObservationFault();
    if(readerPhase!=='pending'||restoreFileReaderActive!==reader)return;
    readerPhase='finished';restoreFileReaderActive=null;
    alert("ファイルを読み込めませんでした。\n現在のデータは変更されていません。");e.target.value="";
  };reader.onabort=function(){
    markRestoreObservationFault();
    if(readerPhase!=='pending'||restoreFileReaderActive!==reader)return;
    readerPhase='finished';restoreFileReaderActive=null;
  };try{reader.readAsText(file);}catch(readErr){
    markRestoreObservationFault();
    if(readerPhase==='pending'&&restoreFileReaderActive===reader){
      readerPhase='finished';restoreFileReaderActive=null;
    }
    throw readErr;
  }
}
if(entrypoints.register({version:1,backup:encryptedBackupData,restore:encryptedRestoreData})!==true)
  throw new Error("Encrypted backup entry points could not be registered safely");
async function decodeMigrationBackup(file,password){
  var decoded=parseBackupEnvelope(await cryptoCodec().decrypt(file,password));
  if(decoded.legacy)throw validationError('バックアップの店舗・年度情報を確認できません。');
  validateBackupInfo(decoded.info,decoded.data);
  return decoded;
}
async function verifyMigrationBackup(file,password,sourceRaw){
  var decoded=await decodeMigrationBackup(file instanceof Blob?await readEncryptedBackupFile(file):file,password);
  var storage=window.InsightStorage;
  if(storage.serialize(decoded.data)!==storage.serialize(JSON.parse(sourceRaw)))
    throw validationError('バックアップと移行元のデータが一致しません。');
  return {createdAt:decoded.info.createdAt,stores:backupStoreInfo(decoded.data)};
}
async function readEncryptedBackupFile(file){
  if(!(file instanceof Blob)||file.size>ENCRYPTED_FILE_LIMIT)
    throw validationError('36MiB以下の暗号化バックアップを選んでください。');
  try{return JSON.parse(await file.text());}
  catch(_){throw validationError('バックアップファイルを読み込めませんでした。');}
}
async function readRestoreCandidate(file,password){
  var decoded=await decodeMigrationBackup(await readEncryptedBackupFile(file),password);
  var snapshot=normalizeBackup(decoded.data);
  if(validationOnly)window.InsightSalesCount.ensure(snapshot);
  runRestorePreflight(snapshot);
  return {snapshot,summary:{createdAt:decoded.info.createdAt,stores:backupStoreInfo(snapshot)}};
}
async function inspectMissingStorageBackup(file,password){
  return (await readRestoreCandidate(file,password)).summary;
}
async function encodeCommittedBackup(snapshot,password){
  var now=new Date(),data=window.InsightStorage.migrateSnapshot(snapshot);
  var encrypted=await cryptoCodec().encrypt(buildBackupEnvelope(data,now),password);
  return {encrypted:encrypted,filename:'Insight_'+backupStamp(now)+'.json'};
}
window.InsightMigrationBackupV1=Object.freeze({
  confirm:confirmMigrationBackup,assertReady:assertMigrationReady,verify:verifyMigrationBackup,
  inspectMissingStorage:inspectMissingStorageBackup,readRestoreCandidate:readRestoreCandidate,
  encodeCommitted:encodeCommittedBackup,downloadEncrypted:downloadBackupPayload,
  beginNormalDownload:function(){return beginBackupDownload('normal');}
});
})();
