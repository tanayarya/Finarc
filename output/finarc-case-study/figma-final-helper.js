
const page=await figma.getNodeByIdAsync('11:2');await figma.setCurrentPageAsync(page);
const root=await figma.getNodeByIdAsync('11:25');
const ids=[],mutated=[],removed=[];
const TY={};for(const st of await figma.getLocalTextStylesAsync()){if(st.name.startsWith('Product page / '))TY[st.name.split(' / ')[1]]=st;}
const fonts=new Map();for(const t of root.findAllWithCriteria({types:['TEXT']}))for(const seg of t.getStyledTextSegments(['fontName']))fonts.set(JSON.stringify(seg.fontName),seg.fontName);
for(const st of Object.values(TY))fonts.set(JSON.stringify(st.fontName),st.fontName);
await Promise.all([...fonts.values()].map(f=>figma.loadFontAsync(f)));
const varIds={ink:'11:4',white:'11:5',paper:'11:6',soft:'11:7',muted:'11:8',line:'11:9',inverse:'11:10',darkline:'11:11'};
const V=Object.fromEntries(await Promise.all(Object.entries(varIds).map(async([k,v])=>[k,await figma.variables.getVariableByIdAsync('VariableID:'+v)])));
const [labelC,slotC]=await Promise.all([figma.getNodeByIdAsync('11:27'),figma.getNodeByIdAsync('11:29')]);
const palette={ink:[17,17,17],white:[255,255,255],paper:[248,248,246],soft:[240,240,237],muted:[98,98,94],line:[222,222,218],inverse:[189,189,183],darkline:[59,59,56]};
const paint=k=>{const [r,g,b]=palette[k].map(v=>v/255);return figma.variables.setBoundVariableForPaint({type:'SOLID',color:{r,g,b}},'color',V[k]);};
function collect(n){ids.push(n.id);return n;}
function frame(p,name,x,y,w,h,bg=null,r=0){const n=collect(figma.createFrame());p.appendChild(n);n.name=name;n.resize(w,h);n.x=x;n.y=y;n.fills=bg?[paint(bg)]:[];n.cornerRadius=r;n.clipsContent=true;return n;}
function group(p,name,x,y,w,gap=24,dir='VERTICAL'){const n=collect(figma.createAutoLayout(dir));p.appendChild(n);n.name=name;n.resize(w,10);n.primaryAxisSizingMode=dir==='VERTICAL'?'AUTO':'FIXED';n.counterAxisSizingMode=dir==='VERTICAL'?'FIXED':'AUTO';n.itemSpacing=gap;n.fills=[];n.x=x;n.y=y;n.clipsContent=false;n.paddingBottom=10;return n;}
function line(p,str,x,y,w,kind='body',color='ink',align='LEFT'){const n=collect(figma.createText());p.appendChild(n);n.name=str.slice(0,70);n.textStyleId=TY[kind].id;n.characters=str;n.fills=[paint(color)];n.resize(w,10);n.textAutoResize='HEIGHT';n.textAlignHorizontal=align;n.x=x;n.y=y;return n;}
function heading(p,copy,x,y,w,kind='title',col='ink'){const g=group(p,'Headline',x,y,w,0);line(g,copy,0,0,w,kind,col);return g;}
function copyStack(p,name,x,y,w,title,body,dark=false){const g=group(p,name,x,y,w,22);line(g,title,0,0,w,'feature',dark?'white':'ink');line(g,body,0,0,w,'body',dark?'inverse':'muted');return g;}
function rect(p,name,x,y,w,h,color='line',r=0){const n=collect(figma.createRectangle());p.appendChild(n);n.name=name;n.resize(w,h);n.x=x;n.y=y;n.fills=[paint(color)];n.cornerRadius=r;return n;}
function rule(p,x,y,w,color='line'){return rect(p,'Hairline',x,y,w,1,color);}
function round(p,x,y,w,h,bg='soft',r=32){return frame(p,'Editorial panel',x,y,w,h,bg,r);}
function tag(p,ch,x=72,y=88,dark=false){const n=labelC.createInstance();p.appendChild(n);n.name='Section • '+ch;n.setProperties({'Label#11:0':ch});n.x=x;n.y=y;if(dark){n.strokes=[paint('darkline')];for(const t of n.findAllWithCriteria({types:['TEXT']}))t.fills=[paint('inverse')];}ids.push(n.id,...n.findAll(()=>true).map(x=>x.id));return n;}
function ui(p,ch,x,y,w,h,dark=false){const n=slotC.createInstance();p.appendChild(n);n.name='UI placeholder • '+ch;n.setProperties({'Screen#11:1':ch});n.resize(w,h);n.x=x;n.y=y;n.cornerRadius=24;if(dark){n.fills=[paint('ink')];n.strokes=[paint('darkline')];for(const t of n.findAllWithCriteria({types:['TEXT']}))t.fills=[paint('inverse')];}ids.push(n.id,...n.findAll(()=>true).map(x=>x.id));return n;}
function svg(p,name,x,y,w,h,inside){const n=figma.createNodeFromSvg('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'">'+inside+'</svg>');p.appendChild(n);n.name=name;n.x=x;n.y=y;ids.push(n.id,...n.findAll(()=>true).map(x=>x.id));return n;}
function ellipse(p,x,y,w,h,col='line',fill=null){const n=collect(figma.createEllipse());p.appendChild(n);n.name='Editorial arc';n.resize(w,h);n.x=x;n.y=y;n.fills=fill?[paint(fill)]:[];n.strokes=[paint(col)];n.strokeWeight=1;return n;}
function cut(p,x,y,w,h){const n=frame(p,'Transparent lifestyle cutout',x,y,w,h);n.fills=[{type:'IMAGE',imageHash:'1126ec0265a81d4f44d98880e7926f950bd37a34',scaleMode:'FIT'}];return n;}
async function reset(id,h,bg,name){const s=await figma.getNodeByIdAsync(id);removed.push(...s.findAll(()=>true).map(n=>n.id));for(const c of [...s.children])c.remove();s.resize(1440,h);s.layoutSizingHorizontal='FILL';s.fills=[paint(bg)];s.name=name;s.placeholder=true;mutated.push(s.id);return s;}
function output(){return {createdNodeIds:ids,mutatedNodeIds:mutated,removedNodeIds:removed,master:{id:root.id,w:root.width,h:root.height}};}
