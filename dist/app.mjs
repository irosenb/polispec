import { compile, examples, toGeoJSON, toOBJ } from './compiler.mjs';
import { Viewer, palette } from './viewer.mjs';
import { createOBJPackage } from './obj-package.mjs';

const element = id => document.getElementById(id);
const editor = element('source');
const highlightedSource = element('highlight');
const lineNumbers = element('lineNumbers');
const viewer = new Viewer(element('scene'));
const exampleSelect = element('examples');
const storageKey = 'polispec-osm-experimental-source-v1';
let currentModel = null;
let compilationResult = null;
let displayUnit = 'ft';
let compileTimer;
let sourceChanged = false;
for (const name of Object.keys(examples)) exampleSelect.add(new Option(name,name));
exampleSelect.add(new Option('Custom project',''));
function formatNumber(value, digits=0) { return Number(value).toLocaleString(undefined,{maximumFractionDigits:digits}); }
function projectFilename(name) { return (name.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'project')+'.polispec'; }
function escapeHtml(source) { return source.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function synchronizeScroll() {
    highlightedSource.scrollTop=editor.scrollTop;
    highlightedSource.scrollLeft=editor.scrollLeft;
    lineNumbers.scrollTop=editor.scrollTop;
}
function highlightCode() {
    const lines=editor.value.split('\n');
    highlightedSource.innerHTML=lines.map(line=>{
        if(line.trim().startsWith('#'))return '<span class="tok-comment">'+escapeHtml(line)+'</span>';
        const repeatDeclaration=line.match(/^(\s*)(repeat)(\s+)(\d+|\$[a-z_][a-z_0-9]*)(\s+buildings)(.*)$/);
        if(repeatDeclaration){
            const [,indentation,keyword,space,count,buildings,rest]=repeatDeclaration;
            return escapeHtml(indentation)+'<span class="tok-key">'+keyword+'</span>'+space+'<span class="tok-num">'+escapeHtml(count)+'</span><span class="tok-key">'+buildings+'</span><span class="tok-name">'+escapeHtml(rest)+'</span>';
        }
        const declaration=line.match(/^(\s*)([a-z_][a-z_0-9]*)(\s+["'][^"']+["'](?:\s+of\s+["'][^"']+["'])?)?(\s*:)(.*)$/);
        if(!declaration)return escapeHtml(line);
        const [,indentation,keyword,name,colon,value]=declaration;
        const isNumber=/^\s*(?:[+-]?\d|\$[a-z_])/.test(value);
        return escapeHtml(indentation)+'<span class="tok-key">'+escapeHtml(keyword)+'</span>'+(name?'<span class="tok-name">'+escapeHtml(name)+'</span>':'')+escapeHtml(colon)+'<span class="'+(isNumber?'tok-num':'tok-value')+'">'+escapeHtml(value)+'</span>';
    }).join('\n')+'\n';
    const diagnosticsByLine=new Map(compilationResult?.diagnostics.map(diagnostic=>[diagnostic.line,diagnostic.severity])||[]);
    lineNumbers.innerHTML=lines.map((_,index)=>{
        const severity=diagnosticsByLine.get(index+1);
        return '<span class="'+(severity==='error'?'err':severity==='warning'?'warn':'')+'">'+(index+1)+'</span>';
    }).join('\n')+'\n';
    synchronizeScroll();
}
function updateCursor() {
    const precedingLines=editor.value.slice(0,editor.selectionStart).split('\n');
    element('position').textContent='Ln '+precedingLines.length+', Col '+(precedingLines.at(-1).length+1);
}
function addDetailRow(container,left,right,className='') {
    const row=document.createElement('div');
    row.className='detail-row';
    const label=document.createElement('span'),value=document.createElement('b');
    label.textContent=left;value.textContent=right;value.className=className;
    row.append(label,value);container.append(row);
}
function updateMetrics() {
    if(!currentModel)return;
    const isMetric=displayUnit==='m';
    const lengthFactor=isMetric?1/3.280839895:1;
    const areaFactor=lengthFactor**2;
    const areaUnit=isMetric?'m²':'ft²';
    const model=currentModel;
    element('height').textContent=formatNumber(model.height*lengthFactor,1)+' '+displayUnit;
    element('area').textContent=formatNumber(model.area*areaFactor)+' '+areaUnit;
    element('far').textContent=model.far.toFixed(2);
    element('units').textContent=formatNumber(model.units);
    element('floorCount').textContent='· '+model.objects.length+' objects';
    const program=element('program');
    program.replaceChildren();
    for(const object of model.objects){
        const detail=object.type==='building'?object.floors.length+' fl · '+formatNumber(object.area*areaFactor)+' '+areaUnit:formatNumber(object.width*object.depth*areaFactor)+' '+areaUnit;
        addDetailRow(program,object.name+' · '+object.type,detail);
    }
    const widthLabel = formatNumber(model.site.width * lengthFactor, 1) + ' ' + displayUnit + (model.site.autoWidth ? ' (auto)' : '');
    const depthLabel = formatNumber(model.site.depth * lengthFactor, 1) + ' ' + displayUnit + (model.site.autoDepth ? ' (auto)' : '');
    addDetailRow(program, 'Site dimensions', widthLabel + ' × ' + depthLabel);
    addDetailRow(program,'Site area',formatNumber(model.site.area*areaFactor)+' '+areaUnit);
    const checks=element('checks');checks.replaceChildren();
    for(const object of model.objects){
        const placement=object.placement;
        const relationship = placement.direction === 'center' ? 'Site center'
            : placement.direction === 'offset'
                ? formatNumber(placement.east * lengthFactor, 1) + ' ' + displayUnit + ' east, ' + formatNumber(placement.north * lengthFactor, 1) + ' ' + displayUnit + ' north'
            : placement.direction === 'crosses'
                ? 'Crosses ' + placement.reference + ' · offset ' + formatNumber(placement.distance * lengthFactor, 1) + ' ' + displayUnit + ' · ' + formatNumber(object.angle, 1) + '°'
                : placement.direction.replaceAll('_',' ') + ' ' + placement.reference + ' · ' + formatNumber(placement.distance * lengthFactor, 1) + ' ' + displayUnit;
        addDetailRow(checks,object.name,relationship);
    }
    for(const check of model.checks){
        const factor=check.label==='Height'?lengthFactor:1;
        addDetailRow(checks,check.label,(check.pass?'✓ ':'! ')+formatNumber(check.actual*factor,2)+' / '+formatNumber(check.limit*factor,2),check.pass?'pass':'fail');
    }
    viewer.unit=displayUnit;viewer.draw();
}
function jumpToLine(lineNumber) {
    const lines=editor.value.split('\n');
    const start=lines.slice(0,lineNumber-1).join('\n').length+(lineNumber>1?1:0);
    editor.focus();editor.setSelectionRange(start,start+(lines[lineNumber-1]||'').length);
    editor.scrollTop=Math.max(0,(lineNumber-4)*24);updateCursor();synchronizeScroll();
}
function runCompilation() {
    clearTimeout(compileTimer);
    compilationResult=compile(editor.value);sourceChanged=false;
    const errors=compilationResult.diagnostics.filter(diagnostic=>diagnostic.severity==='error');
    const warnings=compilationResult.diagnostics.filter(diagnostic=>diagnostic.severity==='warning');
    element('status').className='status'+(errors.length?' error':warnings.length?' warning':'');
    element('status').textContent=errors.length?errors.length+' error'+(errors.length===1?'':'s'):warnings.length?'Compiled with warnings':'Compiled';
    element('diagCount').textContent=compilationResult.diagnostics.length;
    const diagnosticPanel=element('diagnostics');diagnosticPanel.replaceChildren();
    if(!compilationResult.diagnostics.length){
        const message=document.createElement('div');message.className='diag-ok';message.textContent='✓ All spatial relationships resolved.';diagnosticPanel.append(message);
    }
    for(const diagnostic of compilationResult.diagnostics){
        const button=document.createElement('button');button.className='diag-msg '+diagnostic.severity;
        button.textContent=(diagnostic.severity==='error'?'Error':'Warning')+' · Line '+diagnostic.line+' — '+diagnostic.message;
        button.addEventListener('click',()=>jumpToLine(diagnostic.line));diagnosticPanel.append(button);
    }
    if(compilationResult.model){
        currentModel=compilationResult.model;viewer.setModel(currentModel);
        element('modelName').textContent=currentModel.name;
        element('filename').textContent=projectFilename(currentModel.name);
        const legend=element('legend');legend.replaceChildren();
        const categories=new Set(currentModel.objects.flatMap(object=>object.type==='building'?object.segments.map(segment=>segment.material):[object.type]));
        for(const category of categories){
            const item=document.createElement('span'),swatch=document.createElement('i');swatch.className='swatch';swatch.style.background=palette[category];
            item.append(swatch,document.createTextNode(category));legend.append(item);
        }
        updateMetrics();
    }
    element('stale').hidden=!!compilationResult.model||!currentModel;
    element('geojson').disabled=!compilationResult.model;
    element('obj').disabled=!compilationResult.model;
    element('objMass').disabled=!compilationResult.model;
    highlightCode();
    try{localStorage.setItem(storageKey,editor.value);}catch{}
}
function handleEditorChange(){
    sourceChanged=true;compilationResult=null;highlightCode();updateCursor();exampleSelect.value='';
    element('status').className='status warning';element('status').textContent='Changes pending';element('stale').hidden=!currentModel;element('geojson').disabled=true;element('obj').disabled=true;element('objMass').disabled=true;
    clearTimeout(compileTimer);if(element('live').checked)compileTimer=setTimeout(runCompilation,220);
}
function downloadFile(content,name,mimeType){
    const url=URL.createObjectURL(new Blob([content],{type:mimeType}));
    const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function selectCamera(viewName){
    viewer.view(viewName);
    document.querySelectorAll('[data-view]').forEach(button=>button.classList.toggle('selected',button.dataset.view===viewName));
}
editor.addEventListener('input',handleEditorChange);
editor.addEventListener('scroll',synchronizeScroll);
editor.addEventListener('click',updateCursor);
editor.addEventListener('keyup',updateCursor);
editor.addEventListener('keydown',event=>{
    if(event.key==='Tab'){
        event.preventDefault();editor.setRangeText('    ',editor.selectionStart,editor.selectionEnd,'end');handleEditorChange();
    }else if(event.key==='Enter'&&!event.ctrlKey&&!event.metaKey){
        event.preventDefault();
        const precedingLine=editor.value.slice(0,editor.selectionStart).split('\n').at(-1);
        const indentation=precedingLine.match(/^ */)[0]+(precedingLine.trimEnd().endsWith(':')?'    ':'');
        editor.setRangeText('\n'+indentation,editor.selectionStart,editor.selectionEnd,'end');handleEditorChange();
    }
});
document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){event.preventDefault();runCompilation();}});
element('compile').onclick=runCompilation;
element('live').onchange=()=>{if(element('live').checked&&sourceChanged)runCompilation();};
exampleSelect.onchange=()=>{if(examples[exampleSelect.value]){editor.value=examples[exampleSelect.value];editor.scrollTop=0;editor.setSelectionRange(0,0);runCompilation();updateCursor();selectCamera('iso');}};
document.querySelectorAll('[data-view]').forEach(button=>button.onclick=()=>selectCamera(button.dataset.view));
element('resetCamera').onclick=()=>selectCamera('iso');
for(const [buttonId,property] of [['relations','showRelations'],['labels','showLabels']]){
    element(buttonId).onclick=()=>{viewer[property]=!viewer[property];element(buttonId).classList.toggle('selected',viewer[property]);element(buttonId).setAttribute('aria-pressed',String(viewer[property]));viewer.draw();};
}
document.querySelectorAll('[data-unit]').forEach(button=>button.onclick=()=>{
    displayUnit=button.dataset.unit;document.querySelectorAll('[data-unit]').forEach(candidate=>candidate.classList.toggle('selected',candidate===button));updateMetrics();
});
element('save').onclick=()=>downloadFile(editor.value,element('filename').textContent||'project.polispec','text/plain');
const downloadMenu = element('downloadMenu');
const downloadTrigger = downloadMenu.querySelector('summary');

function closeDownloadMenu(restoreFocus = false) {
    if (!downloadMenu.open) return;
    downloadMenu.open = false;
    if (restoreFocus) downloadTrigger.focus();
}

document.addEventListener('click', event => {
    if (!downloadMenu.contains(event.target)) closeDownloadMenu();
});
downloadMenu.addEventListener('keydown', event => {
    if (event.key === 'Escape' && downloadMenu.open) {
        event.preventDefault();
        closeDownloadMenu(true);
    }
});
for (const downloadId of ['geojson', 'obj', 'objMass']) {
    element(downloadId).addEventListener('click', () => closeDownloadMenu(true));
}

element('geojson').onclick=()=>{
    if(!compilationResult?.model)return;
    try{downloadFile(JSON.stringify(toGeoJSON(compilationResult.model),null,2),projectFilename(compilationResult.model.name).replace(/\.polispec$/,'.geojson'),'application/geo+json');}
    catch(error){window.alert(error.message);}
};
element('obj').onclick=()=>{
    if(!compilationResult?.model)return;
    try{
        const model = compilationResult.model;
        const filename = projectFilename(model.name).replace(/\.polispec$/,'');
        downloadFile(createOBJPackage(model, { unit: displayUnit, filename }), filename + '-textured.zip', 'application/zip');
    }catch(error){window.alert(error.message);}
};
element('objMass').onclick=()=>{
    if(!compilationResult?.model)return;
    try{
        const model = compilationResult.model;
        const filename = projectFilename(model.name).replace(/\.polispec$/,'.obj');
        downloadFile(toOBJ(model, { unit: displayUnit }), filename, 'text/plain');
    }catch(error){window.alert(error.message);}
};
element('import').onclick=()=>element('fileInput').click();
element('fileInput').onchange=async()=>{
    const file=element('fileInput').files[0];if(file){editor.value=await file.text();exampleSelect.value='';runCompilation();editor.scrollTop=0;updateCursor();}
    element('fileInput').value='';
};
element('guide').onclick=()=>element('reference').showModal();
element('closeRef').onclick=()=>element('reference').close();
let savedSource;
try{savedSource=localStorage.getItem(storageKey);}catch{}
editor.value=savedSource??examples['Repeatable neighborhood'];
exampleSelect.value=Object.keys(examples).find(name=>examples[name]===editor.value)||'';
runCompilation();updateCursor();

// The importer deliberately generates normal editable source instead of a hidden model.
export function loadImportedSource(source) {
    editor.value = source;
    editor.scrollTop = 0;
    editor.setSelectionRange(0, 0);
    exampleSelect.value = '';
    runCompilation();
    updateCursor();
    selectCamera('top');
}
