const path=require('node:path');

module.exports={
  testDir:path.join(__dirname,'tests','e2e'),
  testMatch:['first-start.spec.cjs','analysis-empty-question.spec.cjs','waste-input-layout.spec.cjs','waste-analysis-pages.spec.cjs','input-analysis-workspace.spec.cjs','management-workspace.spec.cjs','input-date-hints.spec.cjs','today-input-cards.spec.cjs','dashboard-kpi-colors.spec.cjs','indexeddb-storage-draft.spec.cjs','daily-bar-tooltip.spec.cjs','backup-encryption.spec.cjs','cache-transition.spec.cjs','webkit-smoke.spec.cjs','card-print-density.spec.cjs','saved-report.spec.cjs','sales-count-year-warning.spec.cjs','order-forecast.spec.cjs','event-demand-categories.spec.cjs','event-day-scroll.spec.cjs','sale-results-history-scroll.spec.cjs','weather-picker.spec.cjs','inline-events.spec.cjs','runtime-csp.spec.cjs','weather-sales-view.spec.cjs','sales-operation-observer.spec.cjs','sales-calendar-layout.spec.cjs','weather-bulk-operation-observer.spec.cjs','hourly-save-operation-observer.spec.cjs','weather-location-operation-observer.spec.cjs','weather-location-clear-operation-observer.spec.cjs','waste-budget-save-operation-observer.spec.cjs','kyaku-month-clear-operation-observer.spec.cjs','daily-sales-waste-clear-operation-observer.spec.cjs','quick-selected-clear-operation-observer.spec.cjs','quick-save-operation-observer.spec.cjs','input-save-operation-observer.spec.cjs','store-selector-operation-observer.spec.cjs','restore-operation-observer.spec.cjs'],
  timeout:45000,
  expect:{timeout:10000},
  fullyParallel:false,
  workers:1,
  retries:0,
  reporter:[['line']],
  use:{
    baseURL:'http://127.0.0.1:4173',
    browserName:'webkit',
    headless:true,
    viewport:{width:1194,height:834}
  },
  webServer:{
    command:'python3 -m http.server 4173 --bind 127.0.0.1',
    url:'http://127.0.0.1:4173/Index.html',
    reuseExistingServer:false,
    timeout:30000
  }
};

