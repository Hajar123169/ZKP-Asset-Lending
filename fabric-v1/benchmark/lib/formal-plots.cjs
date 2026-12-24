'use strict';
const fs=require('node:fs'),path=require('node:path');
const sharp=require('sharp');
const BLUE='#2563eb',TEAL='#0d9488',INK='#334155',GRID='#e8edf3';
function base(title,yTitle,width=560,height=300){
 return {$schema:'https://vega.github.io/schema/vega/v6.json',width,height,padding:{left:76,right:28,top:54,bottom:66},background:'white',title:{text:title,anchor:'start',font:'sans-serif',fontSize:18,fontWeight:600,color:'#0f172a',offset:22},config:{axis:{labelFont:'sans-serif',labelFontSize:12,titleFont:'sans-serif',titleFontSize:13,labelColor:INK,titleColor:INK,domainColor:'#b9c5d4',tickColor:'#b9c5d4',gridColor:GRID,titlePadding:15},legend:{labelFont:'sans-serif',labelFontSize:12,titleFont:'sans-serif',symbolSize:110,padding:10},text:{font:'sans-serif'}},data:[],scales:[],axes:[{orient:'bottom',scale:'x',title:'Charge demandée (TPS)',labelPadding:9},{orient:'left',scale:'y',title:yTitle,grid:true,labelPadding:7}],marks:[]};
}
function barSpec(title,yTitle,values,series,colors,domainMax=null){
 const spec=base(title,yTitle);const count=series.length;
 spec.data=[{name:'table',values:values.map(row=>({...row,seriesIndex:series.indexOf(row.series)}))}];
 const loads=[...new Set(values.map(v=>v.load))],maximum=domainMax||Math.max(1,...values.map(v=>v.high))*1.16;
 spec.scales=[{name:'x',type:'band',domain:loads,range:'width',paddingInner:.24,paddingOuter:.12},{name:'y',type:'linear',domain:[0,maximum],range:'height',nice:true},{name:'color',type:'ordinal',domain:series,range:colors}];
 if(count>1)spec.legends=[{fill:'color',orient:'top',direction:'horizontal',title:null,offset:8,labelLimit:420}];
 const center="scale('x',datum.load)+bandwidth('x')*(datum.seriesIndex+0.5)/"+count;
 const width="bandwidth('x')*0.82/"+count;
 spec.marks=[
 {type:'rect',from:{data:'table'},encode:{enter:{x:{signal:center+'-('+width+')/2'},width:{signal:width},y:{scale:'y',field:'value'},y2:{scale:'y',value:0},fill:{scale:'color',field:'series'},cornerRadiusTopLeft:{value:3},cornerRadiusTopRight:{value:3}}}},
 {type:'rule',from:{data:'table'},encode:{enter:{x:{signal:center},y:{scale:'y',field:'low'},y2:{scale:'y',field:'high'},stroke:{value:INK},strokeWidth:{value:1.3}}}},
 {type:'rule',from:{data:'table'},encode:{enter:{x:{signal:center+'-4'},x2:{signal:center+'+4'},y:{scale:'y',field:'high'},stroke:{value:INK},strokeWidth:{value:1.3}}}},
 {type:'text',from:{data:'table'},encode:{enter:{x:{signal:center},y:{scale:'y',field:'high',offset:-10},text:{signal:"format(datum.value,'.2f')"},align:{value:'center'},fontSize:{value:12},fill:{value:INK}}}}
 ];return spec;
}
function lineSpec(title,yTitle,values,colors=[BLUE,TEAL],width=560,height=300,domainMax=null){
 const spec=base(title,yTitle,width,height);spec.data=[{name:'table',values}];
 const series=[...new Set(values.map(v=>v.series))],loads=[...new Set(values.map(v=>v.requestedTps))];
 spec.scales=[{name:'x',type:'point',domain:loads,range:'width',padding:.15},{name:'y',type:'linear',domain:[0,domainMax||Math.max(1,...values.map(v=>v.high))*1.15],range:'height',nice:true},{name:'color',type:'ordinal',domain:series,range:colors}];
 if(series.length>1)spec.legends=[{stroke:'color',orient:'top',direction:'horizontal',title:null,offset:8,labelLimit:420}];
 spec.marks=[{type:'group',from:{facet:{name:'lines',data:'table',groupby:'series'}},marks:[
 {type:'area',from:{data:'lines'},encode:{enter:{x:{scale:'x',field:'requestedTps'},y:{scale:'y',field:'low'},y2:{scale:'y',field:'high'},fill:{scale:'color',field:'series'},fillOpacity:{value:.11}}}},
 {type:'line',from:{data:'lines'},encode:{enter:{x:{scale:'x',field:'requestedTps'},y:{scale:'y',field:'value'},stroke:{scale:'color',field:'series'},strokeWidth:{value:2.5}}}},
 {type:'rule',from:{data:'lines'},encode:{enter:{x:{scale:'x',field:'requestedTps'},y:{scale:'y',field:'low'},y2:{scale:'y',field:'high'},stroke:{scale:'color',field:'series'},strokeWidth:{value:1.2}}}},
 {type:'symbol',from:{data:'lines'},encode:{enter:{x:{scale:'x',field:'requestedTps'},y:{scale:'y',field:'value'},fill:{scale:'color',field:'series'},stroke:{value:'white'},strokeWidth:{value:1.5},size:{value:65}}}}
 ]}];return spec;
}
async function render(spec){const vega=await import('vega');return new vega.View(vega.parse(spec),{renderer:'none'}).toSVG();}
async function exportSvg(directory,name,svg){
 fs.writeFileSync(path.join(directory,name+'.svg'),svg,{flag:'wx'});
 const png=await sharp(Buffer.from(svg),{density:300}).resize({width:3600}).flatten({background:'#ffffff'}).png().withMetadata({density:300}).toBuffer();
 fs.writeFileSync(path.join(directory,name+'.png'),png,{flag:'wx'});
}
async function componentGrid(title,yTitle,resourceRows,metric,lower,upper,color){
 const names=['g10-fabric-v1-orderer','g10-fabric-v1-peer1','g10-fabric-v1-peer2','g10-fabric-v1-chaincode1','g10-fabric-v1-chaincode2','caliper-client'];
 const labels=['Orderer','Pair Org1','Pair Org2','Chaincode Org1','Chaincode Org2','Client Caliper'];
 const top=Math.max(1,...resourceRows.map(r=>r[upper]))*1.12,parts=[];
 for(let index=0;index<names.length;index++){
  const values=resourceRows.filter(r=>r.component===names[index]).map(r=>({requestedTps:r.requestedTps,series:labels[index],value:r[metric],low:Math.max(0,r[lower]),high:r[upper]}));
  const spec=lineSpec(labels[index],yTitle,values,[color],340,195,top);
  spec.title.fontSize=23;spec.config.axis.labelFontSize=18;spec.config.axis.titleFontSize=18;
  spec.axes[1].tickCount=5;
  const svg=await render(spec),root=svg.match(/<svg[^>]*width="([0-9.]+)"[^>]*height="([0-9.]+)"/);
  if(!root)throw new Error('Unable to determine chart dimensions');
  parts.push({svg,width:Number(root[1]),height:Number(root[2])});
 }
 const cellWidth=Math.max(...parts.map(p=>p.width)),cellHeight=Math.max(...parts.map(p=>p.height));
 const columns=3,gap=30,margin=24,header=72,width=margin*2+cellWidth*columns+gap*(columns-1),height=header+cellHeight*2+gap+margin;
 const placed=parts.map((p,i)=>p.svg.replace('<svg ','<svg x="'+(margin+(i%columns)*(cellWidth+gap))+'" y="'+(header+Math.floor(i/columns)*(cellHeight+gap))+'" '));
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'"><rect width="'+width+'" height="'+height+'" fill="white"/><text x="26" y="38" font-family="sans-serif" font-size="26" font-weight="600" fill="#0f172a">'+title+'</text>'+placed.join('')+'</svg>';
}
async function plots(directory,aggregates,resourceRows){
 const out=path.join(directory,'charts');fs.mkdirSync(out);
 const bar=[];
 for(const row of aggregates)for(const [key,label]of[['submittedTps','Soumis'],['confirmedWithinWindowTps','Confirmés dans la fenêtre']])bar.push({load:String(row.requestedTps),series:label,value:row[key+'Mean'],low:Math.max(0,row[key+'Mean']-row[key+'Sd']),high:row[key+'Mean']+row[key+'Sd']});
 await exportSvg(out,'debit',await render(barSpec('Débit observé dans la fenêtre de 60 secondes','Transactions par seconde',bar,['Soumis','Confirmés dans la fenêtre'],[BLUE,TEAL])));
 const lat=aggregates.flatMap(row=>[['meanLatencyMs','Latence moyenne'],['p95LatencyMs','p95 moyen des répétitions']].map(([key,series])=>({requestedTps:row.requestedTps,series,value:row[key+'Mean'],low:Math.max(0,row[key+'Mean']-row[key+'Sd']),high:row[key+'Mean']+row[key+'Sd']})));
 await exportSvg(out,'latence',await render(lineSpec('Latence de confirmation — moyenne et p95','Millisecondes',lat)));
 await exportSvg(out,'cpu',await componentGrid('Utilisation CPU par composant — moyenne ± écart-type','CPU (%)',resourceRows,'meanCpuMean','meanCpuLow','meanCpuHigh',BLUE));
 await exportSvg(out,'ram',await componentGrid('Pics RAM échantillonnés — moyenne et étendue des répétitions','RAM (MiB)',resourceRows,'peakRamMean','peakRamMin','peakRamMax',TEAL));
 await exportSvg(out,'succes',await render(barSpec('Taux de validation finale des emprunts','Succès (%)',aggregates.map(r=>({load:String(r.requestedTps),series:'Succès',value:r.successRateMean*100,low:Math.max(0,(r.successRateMean-r.successRateSd)*100),high:Math.min(100,(r.successRateMean+r.successRateSd)*100)})),['Succès'],[TEAL],108)));
 await exportSvg(out,'tardives',await render(barSpec('Confirmations reçues après la fenêtre de 60 secondes','Transactions par expérience',aggregates.map(r=>({load:String(r.requestedTps),series:'Pendant le drain',value:r.validDuringDrainMean,low:Math.max(0,r.validDuringDrainMean-r.validDuringDrainSd),high:r.validDuringDrainMean+r.validDuringDrainSd})),['Pendant le drain'],[BLUE])));
 return ['debit','latence','cpu','ram','succes','tardives'];
}
module.exports={plots,barSpec,lineSpec};
