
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

const s25=await reset('17:130',2860,'white','25 • Build the habit. Earn the next chapter.');
tag(s25,'The next chapter');
heading(s25,'Build the habit.\nEarn the next chapter.',72,176,1296,'title');
line(s25,'The opportunity is to become the place people return to as their financial lives grow. Start with a focused audience, prove the habit, then expand.',800,458,568,'body','muted');
rule(s25,72,720,1296);
const roadmap=[
 [72,'BUILT TODAY','Connect the\nmoney.','Accounts, holdings, recurring entries, reports and AI context share a financial record.'],
 [520,'NEXT TO VALIDATE','Earn the\nweekly review.','Test whether people return to review balances, upcoming dues and holdings with less effort.'],
 [968,'EXPLORE AFTER','Reduce the\nupkeep.','Explore guided setup, reviewed imports and clearer reconciliation where research reveals friction.']
];
for(const [x,label,title,body]of roadmap){
 ellipse(s25,x,709,22,22,'ink',label==='BUILT TODAY'?'ink':'white');
 const g=group(s25,label,x,790,400,24);
 line(g,label,0,0,400,'label','muted');
 line(g,title,0,0,400,'feature');
 line(g,body,0,0,400,'body','muted');
}
line(s25,'PROPOSED GROWTH PATH',72,1290,1296,'label','muted');
heading(s25,'Make usefulness\na reason to stay.',72,1360,748,'title');
line(s25,'Begin with people already tracking salary, cards, SIPs and PF. Test whether one shared record earns a place in their routine.',850,1410,518,'body','muted');
const proof=round(s25,72,1650,752,960,'ink',32);
line(proof,'THE NEXT PILOT SHOULD ESTABLISH',36,36,680,'label','inverse');
heading(proof,'Earn the\nnext visit.',36,110,680,'title','white');
const proofRows=group(proof,'Questions that make the investment case',36,394,680,38);
for(const [label,copy]of [
 ['REPEAT USE','Do people keep reviewing their money after the novelty fades?'],
 ['RELIABLE RECORDS','Can they explain balances and correct entries with confidence?'],
 ['WILLINGNESS TO PAY','Will hosting, backups and support be valuable enough to pay for?']
]){
 const g=group(proofRows,label,0,0,680,12);
 line(g,label,0,0,680,'label','inverse');
 line(g,copy,0,0,680,'body','white');
}
const acquire=round(s25,848,1650,520,440,'paper',32);
line(acquire,'ACQUISITION HYPOTHESIS',32,32,456,'label','muted');
heading(acquire,'Find the first\ncommitted users.',32,96,456,'feature');
line(acquire,'Test product walkthroughs and finance or self hosting communities. Learn which audience feels the problem most often.',32,255,456,'body','muted');
const revenue=round(s25,848,2113,520,497,'soft',32);
line(revenue,'REVENUE HYPOTHESIS',32,32,456,'label','muted');
heading(revenue,'Test paid\nconvenience.',32,96,456,'feature');
line(revenue,'Explore managed hosting, reliable backups and support as a subscription. Validate willingness to pay and cost to serve before building the offer.',32,250,456,'body','muted');
line(s25,'Proposed roadmap and commercial hypotheses. The pilot, paid offer and growth channels still need validation.',104,2690,1232,'body','muted');
s25.placeholder=false;

const s26=await reset('17:152',2250,'ink','26 • Make room for your next move.');
tag(s26,'A little more perspective',72,88,true);
heading(s26,'Make room for\nyour next move.',72,176,1296,'display','white');
line(s26,'Know what is available, what is committed and what you are building. Give your next decision the context it deserves.',72,538,590,'body','inverse');
const cta=round(s26,72,760,328,74,'white',37);
line(cta,'Start with one account',28,25,260,'label','ink');
svg(cta,'Forward arrow',278,23,28,28,'<path d="M4 14h19M15 6l8 8-8 8" fill="none" stroke="#111111" stroke-width="1.5"/>');
ellipse(s26,652,668,848,848,'darkline');
ellipse(s26,746,762,660,660,'darkline');
cut(s26,724,662,682,1023);
const promise=group(s26,'The everyday outcome',72,1048,566,44);
for(const [title,copy]of [
 ['See where you stand.','Cash, investments and obligations in the same review.'],
 ['Know what is ahead.','Scheduled commitments and dates that deserve attention.'],
 ['Choose the next move.','A decision grounded in the record you have built.']
]){const g=group(promise,title,0,0,566,16);line(g,title,0,0,566,'feature','white');line(g,copy,0,0,566,'body','inverse');}
rule(s26,72,1800,1296,'darkline');
heading(s26,'Less piecing it together.\nMore getting on with life.',72,1876,1296,'feature','white');
line(s26,'Finarc',72,2080,630,'feature','white');
line(s26,'YOUR MONEY, WITH MORE PERSPECTIVE.',816,2140,552,'label','inverse','RIGHT');
s26.placeholder=false;

const s27=await reset('17:164',1770,'paper','27 • The story is clear. So is the evidence.');
tag(s27,'A note on the evidence');
heading(s27,'The story is clear.\nSo is the evidence.',72,176,1296,'title');
line(s27,'A convincing product story makes it clear what exists, what is illustrated, and what still has to be learned.',800,454,568,'body','muted');
const evidence=[
 [72,'Built.','Capabilities were checked against the project implementation: accounts, holdings, recurring records, reports, AI settings and exports.'],
 [520,'Illustrated.','Sample amounts and scenarios explain product behavior. They are not customer outcomes, research findings or investment returns.'],
 [968,'To validate.','Repeat use, acquisition, willingness to pay and the proposed roadmap remain questions for real users and a focused pilot.']
];
for(const[x,title,body]of evidence)copyStack(s27,title,x,704,400,title,body);
rule(s27,72,1104,1296);
heading(s27,'Your screen guide.',72,1174,720,'feature');
line(s27,'26 editable spaces are reserved for your real product screens. Keep the surrounding story and replace each labeled placeholder.',824,1170,544,'body','muted');
const guide=group(s27,'Screen families',72,1375,1296,48,'HORIZONTAL');
for(const [title,list]of [
 ['Everyday money','Overview and accounts\nTelegram and ledger\nBudgets and recurring'],
 ['Wealth and credit','Portfolio and holdings\nCards and dues\nReports and net worth'],
 ['Control and review','AI conversation\nSetup and backup\nInterest review']
]){
 const g=group(guide,title,0,0,400,20);
 line(g,title,0,0,400,'body');
 line(g,list,0,0,400,'body','muted');
}
line(s27,'Product logic was reviewed in the project source. Typography, diagrams and screen spaces remain editable.',72,1692,1296,'label','muted');
s27.placeholder=false;
return {...output(),completed:[s25,s26,s27].map(s=>({id:s.id,name:s.name,h:s.height})),createdCount:ids.length};
