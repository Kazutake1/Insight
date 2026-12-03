const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const shellSource=()=>read('Index.html')+'\n'+read('insight_shell_loader_v1.js');

const ordered=[
  'insight_weather_icon_compat_v1.js',
  'insight_weather_keys_compat_v1.js',
  'insight_yoy_policy_v1.js',
  'insight_date_context_v1.js',
  'insight_hooks_v1.js',
  'insight_storage_v1.js',
  'insight_persist_guard_v1.js',
  'insight_year_manager_v1.js',
  'insight_ops_v1.js',
  'insight_preserve_dailyops_v1.js',
  'insight_quick_date_nav_v1.js',
  'insight_ops_kpifix_v1.js',
  'insight_ai_ops_v1.js',
  'insight_backup_crypto_v1.js',
  'insight_backup_password_v1.js',
  'insight_backup_guard_v1.js',
  'insight_data_health_v1.js',
  'insight_prediction_data_health_v1.js',
  'insight_waste_insights_v1.js',
  'insight_dashboard_year_fix_v1.js',
  'insight_kyaku_insights_v1.js',
  'insight_sales_insights_v1.js',
  'insight_dashboard_kpi_sync_v1.js',
  'insight_kpi_order_v1.js',
  'insight_management_workspace_v1.js',
  'insight_ai_presentation_v1.js',
  'insight_ai_visual_v1.js',
  'insight_events_v1.js',
  'insight_hourly_customers_v1.js',
  'insight_temperature_v1.js',
  'insight_weather_compact_v1.js',
  'insight_weather_temperature_auto_v1.js',
  'insight_weather_location_v1.js',
  'insight_input_weather_temp_v1.js',
  'insight_sales_count_v1.js',
  'insight_numeric_caret_v1.js',
  'insight_trip_inference_v1.js',
  'insight_trip_overrides_v1.js',
  'insight_trip_history_resolver_v1.js',
  'insight_kpi_condition_comparison_v1.js',
  'insight_category_condition_comparison_v1.js',
  'insight_trend_discovery_v1.js',
  'insight_trend_reliability_v1.js',
  'insight_management_outlook_v1.js',
  'insight_sale_results_v1.js',
  'insight_page_title_layout_v1.js',
  'insight_page_period_sync_v1.js',
  'insight_sales_period_selector_v1.js',
  'insight_input_day_nav_v1.js',
  'insight_analysis_period_lock_v1.js',
  'insight_analysis_context_v1.js',
  'insight_weather_sales_readiness_v1.js',
  'insight_weather_sales_trends_v1.js',
  'insight_weather_sales_diagnostics_v1.js',
  'insight_weather_sales_view_v1.js',
  'insight_multiyear_analysis_v1.js',
  'insight_weekday_analysis_v1.js',
  'insight_sale_impact_v1.js',
  'insight_event_impact_v1.js',
  'insight_seasonality_analysis_v1.js',
  'insight_anomaly_explanation_v1.js',
  'insight_event_results_v1.js',
  'insight_daily_anomaly_v1.js',
  'insight_weekly_review_v1.js',
  'insight_monthly_review_v1.js',
  'insight_analysis_history_v1.js',
  'insight_analysis_bundle_v1.js',
  'insight_ai_interpretation_v1.js',
  'insight_ai_context_v1.js',
  'insight_ai_page_comments_v1.js',
  'insight_settings_v1.js',
  'insight_trip_inference_view_v1.js',
  'insight_weather_bulk_v1.js'
];

test('配信資産・機能の読み込み順・IndexedDB移行の版が一致する',()=>{
  const index=read('Index.html');
  const boot=read('insight_shell_boot_v1.js');
  const loader=read('insight_shell_loader_v1.js');
  const payload=read('insight_payload_source_v1.html');
  const storage=read('insight_indexeddb_storage_v1.js');
  const candidate=read('draft/insight_indexeddb_candidate_v1.js');
  function value(source,pattern,label){
    const match=source.match(pattern);
    assert.ok(match,label+' が見つかりません');
    return match[1];
  }

  const build=value(index,/<meta name="insight-shell-version" content="([^"]+)"/,'IndexのBUILD');
  assert.equal(value(boot,/var BUILD="([^"]+)"/,'bootのBUILD'),build);
  assert.equal(value(storage,/const migrationBuild='([^']+)'/,'移行のBUILD'),build);
  assert.doesNotMatch(index,/var orderedFeatureLoads=/);

  const manifest=value(loader,/var orderedFeatureLoads=\[([\s\S]*?)\];/,'機能manifest');
  const entries=manifest.trim().split(/,\s*/).map(entry=>value(entry,/^'([^']+)'$/,'機能manifestの項目'));
  const versions=new Map();
  function asset(entry){
    const match=/^\.\/([\w/.-]+\.(?:html|css|js))\?v=([\w.-]+)$/.exec(entry);
    assert.ok(match,entry+' に明示版がありません');
    const [,name,version]=match;
    assert.ok(fs.statSync(path.join(root,name),{throwIfNoEntry:false})?.isFile(),entry+' のファイルがありません');
    if(versions.has(name))assert.equal(version,versions.get(name),name+' の配信版が異なります');
    versions.set(name,version);
    return name;
  }
  const featureNames=entries.map(asset);
  assert.equal(new Set(featureNames).size,featureNames.length,'機能manifestに重複があります');
  let previous=-1;
  for(const name of ordered){
    const position=featureNames.indexOf(name);
    assert.ok(position>previous,name+' の読み込み順が不正です');
    previous=position;
  }

  let hash=2166136261;
  const manifestText=entries.join('\n');
  for(let index=0;index<manifestText.length;index++){
    hash=Math.imul(hash^manifestText.charCodeAt(index),16777619);
  }
  const signature=(hash>>>0).toString(16).padStart(8,'0');
  assert.equal(value(storage,/const migrationFeatures='([^']+)'/,'移行の機能署名'),signature);
  const runtimeSignature=value(loader,/(function featureSignature\(entries\)\{[\s\S]*?^\})/m,'loaderの機能署名');
  assert.equal(vm.runInNewContext(runtimeSignature+'\nfeatureSignature(entries)',{entries}),signature);

  for(const html of [index,payload]){
    for(const [,entry] of html.matchAll(/\b(?:src|href)="(\.\/[^"]+\.(?:css|js)(?:\?[^"]*)?)"/g))asset(entry);
  }
  assert.equal(versions.get('insight_shell_boot_v1.js'),build);
  assert.equal(versions.get('insight_shell_v1.css'),build);
  assert.ok(versions.has('insight_shell_loader_v1.js'),'外部shell loaderがありません');
  asset(value(loader,/fetch\('(\.\/insight_payload_source_v1\.html[^']*)'/,'payloadの読み込み'));

  const imports=Array.from(loader.matchAll(/import\('(\.\/[^']+)'\)/g),match=>asset(match[1]));
  assert.ok(imports.includes('insight_indexeddb_storage_v1.js'),'移行storageの読み込みがありません');
  assert.ok(imports.includes('insight_indexeddb_migration_preview_v1.js'),'移行・復旧画面の読み込みがありません');
  assert.ok(imports.includes('draft/insight_indexeddb_candidate_v1.js'),'採用後candidateの読み込みがありません');
  const candidateVersion=value(candidate,/const version='([^']+)'/,'candidateの既定版');
  const adopted=Array.from(candidate.matchAll(/loadScript\('(\.\/[^']+)'(?:,\s*'([^']+)')?\)/g),
    ([,file,version])=>asset(file+'?v='+(version??candidateVersion)));
  for(const name of ['insight_indexeddb_quick_input_preview_v1.js','insight_indexeddb_recovery_preview_v1.js',
    'insight_indexeddb_sales_input_preview_v1.js']){
    assert.ok(adopted.includes(name),name+' の採用後の読み込みがありません');
  }

  const recovery=loader.slice(loader.indexOf('async function prepareRecovery(){'));
  const recoveryFiles=Array.from(value(recovery,/const modules=\[([\s\S]*?)\];/,'復旧の資産一覧')
    .matchAll(/'([^']+)'/g),match=>match[1]);
  const recoveryVersion=value(recovery,/insight_indexeddb_recovery_preview_v1\.js'\?'([^']+)'/,'復旧専用資産の版');
  const recoveryDefault=value(recovery,/insight_indexeddb_recovery_preview_v1\.js'\?'[^']+':'([^']+)'/,'復旧資産の既定版');
  assert.ok(recoveryFiles.includes('insight_indexeddb_recovery_preview_v1.js'),'復旧資産がありません');
  for(const name of recoveryFiles){
    const entry=entries.find(entry=>entry.startsWith('./'+name+'?'));
    const fallback=name==='insight_indexeddb_recovery_preview_v1.js'?recoveryVersion:recoveryDefault;
    asset(entry??'./'+name+'?v='+fallback);
  }
});

test('動的なscript挿入はshell loaderの復元専用処理に限定する',()=>{
  const files=fs.readdirSync(root).filter(name=>name.endsWith('.js'));
  const dynamicScript=/createElement\(\s*['"]script['"]\s*\)/g;
  const loader=read('insight_shell_loader_v1.js');
  const start=loader.indexOf('async function prepareRecovery(){');
  const end=loader.indexOf('return window.InsightIndexedDBCandidateV1.start(',start);
  assert.ok(start>=0&&end>start,'復元専用の読み込み処理がありません');
  const recovery=loader.slice(start,end);
  assert.equal(Array.from(recovery.matchAll(dynamicScript)).length,1);
  assert.match(recovery,/script\.dataset\.insightRecoveryModel='true'/);
  const offenders=files.filter(name=>{
    const source=name==='insight_shell_loader_v1.js'?loader.slice(0,start)+loader.slice(end):read(name);
    return Array.from(source.matchAll(dynamicScript)).length>0;
  });
  assert.deepEqual(offenders,[]);
});

test('日付ナビは保存保護モジュールから動的ロードされない',()=>{
  const source=read('insight_preserve_dailyops_v1.js');
  assert.doesNotMatch(source,/insight_quick_date_nav_v1\.js/);
  const index=shellSource();
  assert.ok(index.indexOf('insight_date_context_v1.js')<index.indexOf('insight_hooks_v1.js'));
  assert.ok(index.indexOf('insight_hooks_v1.js')<index.indexOf('insight_storage_v1.js'));
  assert.ok(index.indexOf('insight_storage_v1.js')<index.indexOf('insight_persist_guard_v1.js'));
  assert.ok(index.indexOf('insight_persist_guard_v1.js')<index.indexOf('insight_ops_v1.js'));
  assert.ok(index.indexOf('insight_preserve_dailyops_v1.js')<index.indexOf('insight_quick_date_nav_v1.js'));
});

test('AIと分析補助モジュールはページ別AIより先に確定順で読み込む',()=>{
  const index=shellSource();
  for(const dependency of [
    'insight_ai_ops_v1.js',
    'insight_ai_visual_v1.js',
    'insight_waste_insights_v1.js',
    'insight_sales_insights_v1.js',
    'insight_kyaku_insights_v1.js',
    'insight_dashboard_kpi_sync_v1.js',
    'insight_sale_results_v1.js',
    'insight_page_period_sync_v1.js',
    'insight_sales_period_selector_v1.js',
    'insight_analysis_period_lock_v1.js',
    'insight_analysis_context_v1.js',
    'insight_multiyear_analysis_v1.js',
    'insight_weekday_analysis_v1.js',
    'insight_sale_impact_v1.js',
    'insight_event_impact_v1.js',
    'insight_seasonality_analysis_v1.js',
    'insight_anomaly_explanation_v1.js',
    'insight_daily_anomaly_v1.js',
    'insight_weekly_review_v1.js',
    'insight_monthly_review_v1.js',
    'insight_analysis_history_v1.js',
    'insight_analysis_bundle_v1.js',
    'insight_ai_interpretation_v1.js',
    'insight_ai_context_v1.js'
  ]){
    assert.ok(index.indexOf(dependency)<index.indexOf('insight_ai_page_comments_v1.js'),dependency+' がページ別AIより後です');
  }
});

test('廃棄分析の既存コンパクト表示スタイルは維持する',()=>{
  const source=read('insight_ops_kpifix_v1.js');
  const css=read('insight_payload_core_v1.css');
  assert.match(css,/#iwcRow \.iwc-card\{padding:7px 10px\}/);
  assert.match(css,/#iwcRow \.iwc-kpis\{gap:5px\}/);
  assert.match(css,/#iwcRow \.iwc-kpis\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\);gap:6px;margin-bottom:3px;flex:0 0 auto;\}/);
  assert.doesNotMatch(source,/createElement\(['"]style['"]\)|\.style\.|cssText/);
  assert.doesNotMatch(source,/insightWasteInsightsV1Script/);
});

test('非圧縮payload読込はbootstrap文字列パッチと展開処理に依存しない',()=>{
  const index=shellSource();
  assert.doesNotMatch(index,/insight_bootstrap_patches_v1\.js|InsightBootstrapPatches/);
  assert.match(index,/fetch\('\.\/insight_payload_source_v1\.html\?v=[\w.-]+'/);
  assert.doesNotMatch(index,/Promise\.all\(files\.map|pako\.ungzip|atob\(b64\)/);
  assert.match(index,/orderedFeatureLoads/);
});

