/* Insight shell loader v1: canonical HTML payload loader and feature manifest owner. */
(function(){
function fail(e,canRetry){
  var box=document.createElement('div');
  box.className='insight-load-failure';
  box.setAttribute('role','status');
  box.appendChild(document.createTextNode('Insightの読み込みに失敗しました。'));
  box.appendChild(document.createElement('br'));
  var small=document.createElement('small');
  small.textContent=String(e&&e.message?e.message:e);
  box.appendChild(small);
  if(canRetry===true){
    var retry=document.createElement('button');
    retry.type='button';
    retry.textContent='再読み込み';
    retry.addEventListener('click',function(){location.reload();});
    box.appendChild(retry);
  }
  document.body.replaceChildren(box);
}
if(typeof Chart==='undefined'){fail(new Error('グラフライブラリを読み込めませんでした'),true);return;}
var entryConfig=document.currentScript?.dataset;
var previewHost=entryConfig?.indexeddbPreviewHost;
var orderedFeatureLoads=[
  './insight_weather_icon_compat_v1.js?v=20261019-weather-all-svg-1',
  './insight_weather_keys_compat_v1.js?v=20261019-weather-keys-1',
  './insight_yoy_policy_v1.js?v=20260930-1',
  './insight_ai_compat_core_v1.js?v=20261129-empty-ai-question',
  './insight_date_context_v1.js?v=20260930-1',
  './insight_hooks_v1.js?v=20261126-quick-save-feedback-1',
  './insight_storage_v1.js?v=20261124-indexeddb-preview-7',
  './insight_persist_guard_v1.js?v=20261030-step4-gate3-ab-1',
  './insight_operation_observer_v0.js?v=20261030-step4-gate3-ab-1',
  './insight_year_manager_v1.js?v=20261011-waste-inline-1',
  './insight_ops_v1.js?v=20261129-redline-copy-1',
  './insight_preserve_dailyops_v1.js?v=20261201-sales-input-calendar-clear-2',
  './insight_quick_date_nav_v1.js?v=20261129-input-hints-1',
  './insight_ops_kpifix_v1.js?v=20260930-hooks1',
  './insight_ai_ops_v1.js?v=20260930-hooks2',
  './insight_backup_crypto_v1.js?v=20261126-backup-usage-1',
  './insight_backup_password_v1.js?v=20261125-input-backup-1',
  './insight_backup_guard_v1.js?v=20261204-backup-status-1',
  './insight_data_health_v1.js?v=20261128-daily-wording-1',
  './insight_prediction_data_health_v1.js?v=20261129-settings-details-1',
  './insight_waste_insights_v1.js?v=20261206-waste-ranking-labels-1',
  './insight_dashboard_year_fix_v1.js?v=20261011-waste-inline-year-warning-1',
  './insight_kyaku_insights_v1.js?v=20261202-ai-month-nav-1',
  './insight_sales_insights_v1.js?v=20261202-ai-month-nav-1',
  './insight_dashboard_kpi_sync_v1.js?v=20261007-step3-kpi-value-state-2',
  './insight_kpi_order_v1.js?v=20260930-hooks1',
  './insight_annual_summary_v1.js?v=20261006-csp-style-annual-1',
  './insight_management_workspace_v1.js?v=20261212-analysis-1',
  './insight_ai_presentation_v1.js?v=20261220-customer-weekday-1',
  './insight_ai_visual_v1.js?v=20261205-ai-checks-title-1',
  './insight_events_v1.js?v=20261124-indexeddb-preview-7',
  './insight_hourly_customers_v1.js?v=20261219-hourly-dialog-1',
  './insight_temperature_v1.js?v=20261030-step4-gate3-ab-1',
  './insight_weather_compact_v1.js?v=20261020-weather-manual-revision-1',
  './insight_weather_temperature_auto_v1.js?v=20261020-weather-fetch-stale-guard-1',
  './insight_weather_location_v1.js?v=20261030-step4-gate3-ab-1',
  './insight_input_weather_temp_v1.js?v=20261201-sales-input-calendar-1',
  './insight_sales_card_pdf_v1.js?v=20261213-card-pdf-1',
  './insight_sales_count_v1.js?v=20261213-card-pdf-1',
  './insight_numeric_caret_v1.js?v=20261018-caret-end-1',
  './insight_trip_inference_v1.js?v=20261011-month-infer-1',
  './insight_trip_overrides_v1.js?v=20261011-trip-manual-1',
  './insight_trip_history_resolver_v1.js?v=20261011-trip-averages-1',
  './insight_kpi_condition_comparison_v1.js?v=20261204-management-workspace-1',
  './insight_category_condition_comparison_v1.js?v=20261204-management-workspace-1',
  './insight_trend_discovery_v1.js?v=20261204-management-workspace-1',
  './insight_trend_reliability_v1.js?v=20261204-management-workspace-1',
  './insight_management_outlook_v1.js?v=20261204-management-workspace-1',
  './insight_sale_results_v1.js?v=20261128-analysis-wording-1',
  './insight_page_title_layout_v1.js?v=20261002-title-align',
  './insight_page_period_sync_v1.js?v=20261001-route-order',
  './insight_sales_period_selector_v1.js?v=20261006-input-period-runtime-2',
  './insight_input_day_nav_v1.js?v=20261202-input-save-labels-2',
  './insight_analysis_period_lock_v1.js?v=20261001-sync-owner',
  './insight_analysis_context_v1.js?v=20261004-special-demand',
  './insight_weather_sales_readiness_v1.js?v=20261022-step3-quality-1',
  './insight_weather_sales_trends_v1.js?v=20261022-step3-trends-1',
  './insight_weather_sales_diagnostics_v1.js?v=20261129-settings-details-1',
  './insight_weather_sales_view_v1.js?v=20261129-settings-details-1',
  './insight_multiyear_analysis_v1.js?v=20261003-multiyear-1',
  './insight_weekday_analysis_v1.js?v=20261003-weekday-1',
  './insight_sale_impact_v1.js?v=20261003-sale-impact-1',
  './insight_event_impact_v1.js?v=20261003-event-impact-1',
  './insight_seasonality_analysis_v1.js?v=20261003-seasonality-1',
  './insight_anomaly_explanation_v1.js?v=20261003-anomaly-context-1',
  './insight_event_results_v1.js?v=20261209-event-hourly-total-1',
  './insight_daily_anomaly_v1.js?v=20261003-anomaly-context-1',
  './insight_weekly_review_v1.js?v=20261001-step4',
  './insight_monthly_review_v1.js?v=20261001-step5',
  './insight_analysis_history_v1.js?v=20261001-step6',
  './insight_analysis_bundle_v1.js?v=20261003-bundle-1',
  './insight_ai_interpretation_v1.js?v=20261001-decision-analysis',
  './insight_ai_context_v1.js?v=20261003-ai-pipeline-1',
  './insight_ai_page_comments_v1.js?v=20261220-customer-weekday-1',
  './insight_settings_v1.js?v=20261129-settings-details-2',
  './insight_trip_inference_view_v1.js?v=20261129-settings-details-1',
  './insight_weather_bulk_v1.js?v=20261129-settings-details-1',
  './insight_year_controls_layout_v1.js?v=20261129-redline-copy-1',
  './insight_dark_theme_v1.js?v=20261007-csp-style-dark-theme-1',
  './insight_readability_v1.js?v=20261007-csp-style-readability-global-containers-1',
  './insight_input_chart_cleanup_v1.js?v=20261006-remove-chart-copy-1',
  './insight_weekday_chart_fix_v1.js?v=20261006-waste-zero-past-1',
  './insight_order_forecast_v1.js?v=20261128-analysis-wording-1',
  './insight_report_v1.js?v=20261021-report-calendar-1',
  './insight_report_preview_v1.js?v=20261220-report-sidebar-font-1'
];
function featureSignature(entries){
  var text=entries.join('\n'),hash=2166136261;
  for(var i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,16777619);}
  return ('00000000'+(hash>>>0).toString(16)).slice(-8);
}
var currentFeatureSignature=featureSignature(orderedFeatureLoads);
window.__INSIGHT_FEATURE_SIGNATURE__=currentFeatureSignature;
function loadShell(){
return fetch('./insight_payload_source_v1.html?v=20261220-report-sidebar-font-1',{cache:'no-store'}).then(function(r){if(!r.ok)throw new Error('Insight payload の取得に失敗しました ('+r.status+')');return r.text();}).then(function(html){
if(html.indexOf('<!DOCTYPE html>')!==0&&html.indexOf('<!doctype html>')!==0)throw new Error('HTMLデータの検証に失敗しました');
// STEP5 complete: payload source is self-contained; feature modules are inserted before document.write().

try{
  fetch('./insight_shell_loader_v1.js?insight_manifest_probe='+Date.now(),{cache:'no-store'}).then(function(r){
    if(!r.ok)throw new Error('manifest probe '+r.status);
    return r.text();
  }).then(function(text){
    var start=text.indexOf('var orderedFeatureLoads=['),end=text.indexOf('];',start);
    if(start<0||end<=start)return;
    var remoteEntries=[];
    text.slice(start,end+2).replace(/'([^']+)'/g,function(match,entry){remoteEntries.push(entry);return match;});
    if(!remoteEntries.length)return;
    var remoteFeatureSignature=featureSignature(remoteEntries);
    if(remoteFeatureSignature!==currentFeatureSignature){
      location.replace('./Index.html?insight_build='+encodeURIComponent(window.__INSIGHT_SHELL_VERSION__)+'&insight_manifest='+encodeURIComponent(remoteFeatureSignature));
    }
  }).catch(function(){});
}catch(_){}
var orderedFeatureHtml=orderedFeatureLoads.map(function(entry){return '<script src="'+entry+'"></scr'+'ipt>';}).join('');
html=html.replace('</body>',orderedFeatureHtml+'</body>');
if(window.InsightIndexedDBCandidateV1?.isAdopted()){
  if(!html.includes('<body>'))throw new Error('採用済みデータの画面を安全に開けません。');
  html=html.replace('<body>','<body inert>');
}
document.open();document.write(html);document.close();
});
}

async function start(){
  var releaseOrigin=location.origin==='https://kazutake1.github.io';
  var preview=previewHost==='localhost'&&location.hostname===previewHost;
  if(!releaseOrigin&&!preview)return loadShell();
  if(releaseOrigin&&!['/Insight/','/Insight/Index.html'].includes(location.pathname)){
    throw new Error('Insightの正式なURLから開いてください。');
  }
  // The setting controls new migrations only. Always diagnose saved state on the release origin.
  var allowMigration=preview||entryConfig?.indexeddbMigration==='manual';
  var workers=navigator.serviceWorker;
  if(!workers||workers.controller||await workers.getRegistration(location.href))
    throw new Error('旧版のキャッシュ状態を確認できないため、起動と保存を停止しています。');
  await Promise.all([
    import('./insight_indexeddb_storage_v1.js?v=20261220-report-sidebar-font-1'),
    import('./insight_indexeddb_migration_preview_v1.js?v=20261129-first-start-161'),
    import('./draft/insight_indexeddb_candidate_v1.js?v=20261219-saved-report-1')
  ]);
  async function prepareRecovery(){
    await import('./insight_initial_snapshot_v1.js?v=20261129-first-start-1');
    const modules=['insight_storage_v1.js','insight_events_v1.js','insight_trip_overrides_v1.js','insight_sales_count_v1.js',
      'insight_data_health_v1.js','insight_backup_crypto_v1.js','insight_backup_password_v1.js',
      'insight_backup_guard_v1.js','insight_indexeddb_recovery_preview_v1.js'];
    await Promise.all(modules.map(name=>new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      const src=orderedFeatureLoads.find(entry=>entry.startsWith('./'+name+'?'));
      const version=name==='insight_indexeddb_recovery_preview_v1.js'?'20261204-backup-dialog-close-1':'20261124-indexeddb-preview-7';
      script.src=src??'./'+name+'?v='+version;
      script.dataset.insightRecoveryModel='true';
      script.onload=resolve;
      script.onerror=reject;
      document.body.append(script);
    })));
  }
  return window.InsightIndexedDBCandidateV1.start(document.getElementById('loading'),loadShell,{allowMigration,prepareRecovery});
}
start().catch(fail);
})();
