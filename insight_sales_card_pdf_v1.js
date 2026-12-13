/* 販売カードのPDF出力。印刷プレビューを読み取り、保存データには触れない。 */
(function(root){
  'use strict';
  var doc=root.document;
  var cardPdfFormats=[
    ['a4-p','A4 縦',210,297,5,5,12],['a4-l','A4 横',297,210,7,4,11],
    ['jis-p','B5（JIS）縦',182,257,5,5,10],['jis-l','B5（JIS）横',257,182,7,4,10],
    ['iso-p','B5（ISO）縦',176,250,5,5,10],['iso-l','B5（ISO）横',250,176,7,4,10]
  ];
  function cardPdfModel(sheet,columns){
    function value(node,selector){return node.querySelector(selector)?.textContent.trim()||'';}
    var rows=[];
    sheet.querySelectorAll(':scope > .sc-print-category').forEach(function(section){
      var title=value(section,'h2'),cards=Array.from(section.querySelectorAll('.sc-day'),function(node){
        var weather=node.querySelector('.sc-history-weather'),weatherLabel=weather?.getAttribute('aria-label')||'';
        var svg=weather?.querySelector('.iwx-weather-svg');
        var icon=svg?Array.from(svg.children,function(shape){
          if(shape.localName==='path')return {path:shape.getAttribute('d')};
          if(shape.localName==='circle')return {x:Number(shape.getAttribute('cx')),y:Number(shape.getAttribute('cy')),r:Number(shape.getAttribute('r'))};
          return null;
        }).filter(Boolean):[];
        return {
          date:value(node,'.sc-day-num'),weatherName:weatherLabel.replace(/^天気\s*/,'').split('、')[0],
          high:value(node,'.sc-history-high'),low:value(node,'.sc-history-low'),icon:icon,
          color:node.classList.contains('sun-card')?'#b91c1c':node.classList.contains('sat-card')?'#1d4ed8':'#183753',
          borderColor:node.classList.contains('sun-card')?'#b85959':node.classList.contains('sat-card')?'#4f73b4':'#778391',
          trips:Array.from(node.querySelectorAll('.sc-trip'),function(line){
            return Array.from(line.querySelectorAll('.sc-print-value'),function(field){return field.textContent.trim();});
          }),
          totals:Array.from(node.querySelectorAll('.sc-print-total-value'),function(field){return field.textContent.trim()||'—';})
        };
      });
      for(var i=0;i<cards.length;i+=columns)rows.push({title:i===0?title:null,cards:cards.slice(i,i+columns)});
    });
    return {store:value(sheet,'.sc-print-store'),period:value(sheet,'.sc-print-period'),rows:rows};
  }
  function drawCardPdfPage(ctx,model,rows,format){
    var width=format[2],height=format[3],columns=format[4],rowCount=format[5],margin=format[6];
    var inner=width-margin*2,head=9,sideGap=1.5,verticalGap=2.1,titleHeight=4.1;
    var cardW=(inner-(columns-1)*sideGap)/columns;
    var pitch=(height-2*margin-head+verticalGap)/rowCount;
    var cardH=pitch-titleHeight-verticalGap;
    function label(value,x,y,max,size,color,weight,align){
      ctx.font=(weight||500)+' '+size+'px -apple-system, "Hiragino Sans", "Noto Sans CJK JP", sans-serif';
      ctx.textAlign=align||'left';
      ctx.textBaseline='middle';
      ctx.fillStyle=color||'#1a2c41';
      ctx.fillText(value,x,y,max);
    }
    function fill(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h);}
    function line(x1,y1,x2,y2,color,weight){
      ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.beginPath();
      ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
    }
    function card(c,x,y){
      var p=1.2,l=x+p,r=x+cardW-p,inside=r-l;
      ctx.strokeStyle=c.borderColor;ctx.lineWidth=.34;
      if(typeof ctx.roundRect==='function'){
        ctx.beginPath();ctx.roundRect(x+.17,y+.17,cardW-.34,cardH-.34,1.15);ctx.stroke();
      }else ctx.strokeRect(x+.17,y+.17,cardW-.34,cardH-.34);
      var dateHeight=4.5,colHeight=3.5,totalHeight=7.5,captionHeight=3.35;
      var valueTop=y+p+dateHeight+colHeight;
      var tripHeight=(cardH-2*p-dateHeight-colHeight-totalHeight)/3;
      var labelW=5.0, colW=(inside-labelW)/3;
      var dateW=inside*.43;
      label(c.date,l,y+p+2.25,dateW,2.55,c.color,800);
      var temperature=c.high&&c.low?c.high+'/'+c.low:c.high||c.low, weatherW=inside-dateW-.7;
      if(c.icon.length&&typeof root.Path2D==='function'){
        var size=2.8,top=y+p+.85;
        label(temperature,r,y+p+2.25,weatherW-size-.45,2.25,'#263747',650,'right');
        var tw=Math.min(weatherW-size-.45,ctx.measureText(temperature).width);
        ctx.save();ctx.translate(r-tw-size-.45,top);ctx.scale(size/40,size/40);
        ctx.strokeStyle='#263747';ctx.lineWidth=2.75;ctx.lineCap='round';ctx.lineJoin='round';
        c.icon.forEach(function(shape){
          if(shape.path)ctx.stroke(new root.Path2D(shape.path));
          else{ctx.beginPath();ctx.arc(shape.x,shape.y,shape.r,0,Math.PI*2);ctx.stroke();}
        });
        ctx.restore();
      }else{
        var weather=[c.weatherName,temperature].filter(Boolean).join(' ');
        if(weather)label(weather,r,y+p+2.25,weatherW,2.25,'#263747',650,'right');
      }
      for(var j=0;j<3;j++)label((j+1)+'便',l+labelW+colW*(j+.5),valueTop-colHeight/2,colW-.3,2.25,'#263747',650,'center');
      line(l,valueTop,r,valueTop,'#8794a1',.29);
      ['納品','販売','廃棄'].forEach(function(name,k){
        var yy=valueTop+k*tripHeight;
        if(k===1)fill(l,yy,inside,tripHeight,'#ededed');
        label(name,l+labelW/2,yy+tripHeight/2,labelW-.5,2.25,'#141c25',700,'center');
        for(var j=0;j<3;j++)label(c.trips[k]?.[j]||'—',l+labelW+colW*(j+.5),yy+tripHeight/2,colW-.5,2.7,k===1?'#102c47':'#141c25',k===1?800:700,'center');
      });
      var totalTop=y+cardH-p-totalHeight;
      line(l,totalTop,r,totalTop,'#687786',.32);
      ['納品計','販売計','廃棄計'].forEach(function(name,j){
        var left=l+labelW+colW*j;
        if(j===1)fill(left,totalTop+.3,colW,totalHeight-.3,'#ededed');
        label(name,left+colW/2,totalTop+2.15,colW-.35,2.12,'#263747',700,'center');
        label(c.totals[j]||'—',left+colW/2,totalTop+captionHeight+(totalHeight-captionHeight)/2,colW-.45,2.75,'#141c25',800,'center');
      });
    }
    fill(0,0,width,height,'#fff');
    label(model.store,margin,margin+2.35,inner*.50,2.8,'#111',750);
    label(model.period,width-margin,margin+2.35,inner*.48,2.5,'#111',700,'right');
    rows.forEach(function(row,index){
      var y=margin+head+index*pitch;
      if(row.title){
        line(margin+.35,y+.1,margin+.35,y+3.0,'#527493',.65);
        label(row.title,margin+2,y+1.6,inner-2,2.95,'#183753',750);
      }
      row.cards.forEach(function(c,j){card(c,margin+j*(cardW+sideGap),y+titleHeight);});
    });
  }
  async function buildCardPdf(model,format,current){
    var stream=[],length=0,offsets=[0],encoder=new TextEncoder();
    function append(bytes){stream.push(bytes);length+=bytes.length;}
    function ascii(str){append(encoder.encode(str));}
    function obj(id,value){offsets[id]=length;ascii(id+' 0 obj\n'+value+'\nendobj\n');}
    var count=Math.ceil(model.rows.length/format[5]),kids=[];
    if(!count)throw new Error('No printable cards');
    var w=(format[2]*72/25.4).toFixed(3),h=(format[3]*72/25.4).toFixed(3);
    var canvas=doc.createElement('canvas'),dpi=200;
    canvas.width=Math.round(format[2]*dpi/25.4);canvas.height=Math.round(format[3]*dpi/25.4);
    var ctx=canvas.getContext('2d',{alpha:false});
    if(!ctx)throw new Error('PDF canvas unavailable');
    ctx.scale(canvas.width/format[2],canvas.height/format[3]);
    ascii('%PDF-1.4\n');
    obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
    for(var i=0;i<count;i++)kids.push((3+i*3)+' 0 R');
    obj(2,'<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+count+' >>');
    try{
      for(var pageNo=0;pageNo<count;pageNo++){
        if(!current())return null;
        drawCardPdfPage(ctx,model,model.rows.slice(pageNo*format[5],(pageNo+1)*format[5]),format);
        var jpegBlob=await new Promise(function(resolve,reject){
          canvas.toBlob(function(blob){if(blob&&blob.type==='image/jpeg')resolve(blob);else reject(new Error('PDF image unavailable'));},'image/jpeg',.95);
        });
        if(!current())return null;
        var jpeg=new Uint8Array(await jpegBlob.arrayBuffer());
        var id=3+pageNo*3;
        obj(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Im0 '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>');
        offsets[id+1]=length;
        ascii((id+1)+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+canvas.width+' /Height '+canvas.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n');
        append(jpeg);ascii('\nendstream\nendobj\n');
        var body='q\n'+w+' 0 0 '+h+' 0 0 cm\n/Im0 Do\nQ\n';
        obj(id+2,'<< /Length '+body.length+' >>\nstream\n'+body+'endstream');
      }
    }finally{
      canvas.width=1;canvas.height=1;
    }
    var xref=length;
    ascii('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
    for(var number=1;number<offsets.length;number++)ascii(String(offsets[number]).padStart(10,'0')+' 00000 n \n');
    ascii('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
    return new Blob(stream,{type:'application/pdf'});
  }

  root.InsightSalesCardPdf=Object.freeze({
    formats:Object.freeze(cardPdfFormats.map(format=>Object.freeze(format))),
    readSheet:cardPdfModel,
    build:buildCardPdf
  });
})(typeof window!=='undefined'?window:globalThis);
