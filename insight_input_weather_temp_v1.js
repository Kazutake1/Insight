/* Input weather/temperature reference v1: weather + high/low helpers for sales and customer input. */
(function(root){
  'use strict';
  if(root.__insightInputWeatherTempV1)return;
  root.__insightInputWeatherTempV1=true;

  function finite(value){
    if(value===null||value===undefined||value==='')return null;
    var n=Number(value);
    return Number.isFinite(n)?n:null;
  }

  function fmtTemp(value){
    var n=finite(value);
    if(n===null)return '—';
    return String(Math.trunc(n));
  }

  function iconFor(row){
    var wx=row&&row.weather?String(row.weather):'';
    try{return (WX_ICONS&&WX_ICONS[wx])||'';}catch(_){return '';}
  }

  function iconMarkupFor(row){
    var wx=row&&row.weather?String(row.weather):'';
    return root.InsightWeatherIconCompat?root.InsightWeatherIconCompat.markup(wx):iconFor(row);
  }

  function tempPair(row,spaced){
    var max=fmtTemp(row&&row.tempMaxC);
    var min=fmtTemp(row&&row.tempMinC);
    return spaced?(max+' / '+min+'℃'):(max+'/'+min+'℃');
  }

  function displayText(row,spaced){
    var icon=iconFor(row);
    var pair=tempPair(row,!!spaced);
    return (icon?icon+' ':'')+pair;
  }

  function decorateKyakuGrid(){
    var grid=document.getElementById('kyakuGrid');
    if(!grid||typeof drafts==='undefined'||!drafts.kyaku)return;
    Array.prototype.forEach.call(grid.querySelectorAll('.kyaku-day-card:not(.empty)'),function(card){
      var input=card.querySelector('input.kyaku-input');
      if(!input)return;
      var ri=Number(input.dataset.ri);
      if(!Number.isFinite(ri))return;
      var row=drafts.kyaku[ri]||{};
      var dayEl=card.querySelector('.kyaku-day-num');
      var wx=card.querySelector('.kyaku-wx');
      if(!dayEl)return;
      var icon=iconFor(row);
      dayEl.classList.add('iwt-date-row');
      if(wx)wx.remove();
      var corner=document.createElement('div');
      corner.className='iwt-kyaku-corner';
      corner.setAttribute('aria-label','最高最低気温と天気');
      corner.innerHTML=
        '<span class="iwt-temp">'+tempPair(row,false)+'</span>'+
        (icon?'<span class="iwt-icon">'+iconMarkupFor(row)+'</span>':'');
      card.appendChild(corner);
    });
  }

  var oldKyakuGrid=root.renderKyakuGrid;
  if(typeof oldKyakuGrid==='function'){
    root.renderKyakuGrid=function(){
      var result=oldKyakuGrid.apply(this,arguments);
      decorateKyakuGrid();
      return result;
    };
  }

  root.InsightInputWeatherTemp={
    fmtTemp:fmtTemp,
    tempPair:tempPair,
    displayText:displayText,
    decorateKyakuGrid:decorateKyakuGrid
  };
})(typeof window!=='undefined'?window:globalThis);
