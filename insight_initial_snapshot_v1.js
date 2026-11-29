/* Canonical empty shop data, also used before the main application starts. */
(function(root){
  'use strict';
  if(root.InsightInitialSnapshotV1)return;
  const wasteCategories=Object.freeze(["米飯","調理パン","麺類・その他","デリカテッセン","スイーツ","FF","その他デイリー","パン・ペストリー"]);
  const daysInMonth=[31,28,31,30,31,30,31,31,30,31,30,31];
  function blankHaiki(){
    return Object.fromEntries(wasteCategories.map(category=>[category,0]));
  }
  function blankRow(day){
    return {d:String(day),売上:0,客数:0,買上点数:0,廃棄金額:0,haiki:blankHaiki(),weather:''};
  }
  function blankMonthData(month,year){
    const number=parseInt(year);
    const leap=number%4===0&&(number%100!==0||number%400===0);
    const days=month===1&&leap?29:daysInMonth[month];
    return Array.from({length:days},(_,day)=>blankRow(day+1));
  }
  function blankYearData(year){
    return Object.fromEntries(Array.from({length:12},(_,month)=>[
      (month+1)+'月',blankMonthData(month,year)
    ]));
  }
  function create(year=String(new Date().getFullYear())){
    return {current:'store_1',stores:{store_1:{name:'店舗1',years:[year],data:{[year]:blankYearData(year)}}}};
  }
  function createCommitted(year){
    return root.InsightSalesCount.ensure(root.InsightStorage.migrateSnapshot(create(year)));
  }
  root.InsightInitialSnapshotV1=Object.freeze({create,createCommitted,blankHaiki,blankRow,blankMonthData,blankYearData,wasteCategories,daysInMonth});
})(globalThis);
