// SPDX-License-Identifier: 0BSD
import { inspect, compare, formatted, defaults, sampleBaseline, sampleRevision } from './core.mjs';
const $=id=>document.getElementById(id);
const put=(tag,value,cls)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(value!==null)node.textContent=value;return node;};
const maxSize=500000;
const maxCues=4000;
let report=null;
let loadSequence={before:0,after:0};
function error(msg='') {$('error').textContent=msg;$('error').hidden=!msg;}
function stale() {$('results').hidden=true;report=null;}
function verifyText(txt) {if(txt.length>maxSize)throw Error('Use subtitle files no larger than 500 KB.');}
async function load(file,target) {
  if(!file) return;
  const token=++loadSequence[target];
  error();
  try {
    if(file.size>maxSize)throw Error('Use subtitle files no larger than 500 KB.');
    const txt=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    if(token!==loadSequence[target])return;
    if(txt.includes('\0'))throw Error('Binary input is not supported. Choose a UTF-8 subtitle file.');
    verifyText(txt);
    $(target).value=txt;$(target+'Name').textContent=file.name;stale();
  } catch(e) {if(token===loadSequence[target])error(e instanceof TypeError ? 'This file is not valid UTF-8. Re-save it as UTF-8 and retry.' : e.message);}
}
for(const [target,drop] of [['before','prevDrop'],['after','nextDrop']]) {
  const field=$(target+'File'), zone=$(drop);
  field.addEventListener('change',()=>{load(field.files[0],target);field.value='';});
  $(target).addEventListener('input',()=>{loadSequence[target]++;$(target+'Name').textContent='';error();stale();});
  for(const name of ['dragenter','dragover']) zone.addEventListener(name,e=>{
    if(!Array.from(e.dataTransfer?.types??[]).includes('Files'))return;
    e.preventDefault();zone.classList.add('drag');
  });
  zone.addEventListener('dragleave',e=>{if(!zone.contains(e.relatedTarget)) zone.classList.remove('drag');});
  zone.addEventListener('drop',e=>{
    if(!e.dataTransfer?.files.length)return;
    e.preventDefault();zone.classList.remove('drag');
    if(e.dataTransfer.files.length>1){error('Drop one file into each field.');return;}
    load(e.dataTransfer.files[0],target);
  });
}
function readLimits() {
  const limits={};
  for(const k of Object.keys(defaults)) {
    const input=$(k);limits[k]=input.valueAsNumber;
    if(!input.checkValidity() || !Number.isFinite(limits[k]))throw Error('Enter a valid number for each threshold.');
  }
  if(limits.min>limits.max)throw Error('Shortest cue cannot be longer than the longest cue.');
  return limits;
}
for(const k of Object.keys(defaults))$(k).addEventListener('input',()=>{error();stale();});
function issueList(findings,fixed=[]) {
  if(!findings.length && !fixed.length)return null;
  const list=put('ul',null,'issues');
  for(const x of findings)list.append(put('li',x.message));
  for(const x of fixed)list.append(put('li','Resolved: '+x.message,'fixed'));
  return list;
}
function metric(label,value) {const node=put('div',null,'metric');node.append(put('strong',value),put('span',label));return node;}
function cueTime(cue) {return formatted(cue.start)+' → '+formatted(cue.end);}
function quote(cue,which) {
  const box=put('p',null,'quote');
  box.append(put('b',cue ? which+' · Cue '+cue.index+' · '+cueTime(cue):which),document.createTextNode(cue?.text || '—'));
  return box;
}
function row(item) {
  const node=put('article',null,'result'),head=put('div',null,'result-head');
  const cue=item.after??item.before;
  head.append(put('strong','Cue '+cue.index),put('span',cueTime(cue),'time'));
  if(item.kind==='modified') {if(item.timingChanged)head.append(put('span','TIMING','tag'));if(item.textChanged)head.append(put('span','TEXT','tag'));}
  if(item.kind==='added'||item.kind==='removed')head.append(put('span',item.kind.toUpperCase(),'tag'));
  const issues=issueList(item.newIssues,item.fixedIssues);
  node.append(head);
  if(report.diff) {
    const pair=put('div',null,'pair');
    pair.append(quote(item.before,'Previous'),quote(item.after,'Current'));node.append(pair);
  } else node.append(quote(cue,'Current'));
  if(issues)node.append(issues);
  return node;
}
function renderRows() {
  if(!report)return;
  const filter=$('filter').value;
  const items=report.diff ? report.diff.changes.filter(x=>filter==='all'||(filter==='new'&&x.newIssues.length)||
    (filter==='timing'&&x.timingChanged)||(filter==='text'&&x.textChanged)||(filter==='added'&&x.kind!=='modified')) :
    report.current.cues.filter(c=>report.current.findings[c.index].length)
      .map(c=>({kind:'check',after:c,newIssues:report.current.findings[c.index],fixedIssues:[]}));
  const root=$('rows');
  root.replaceChildren();
  if(!items.length)root.append(put('p',report.current.problems.length || report.previous?.problems.length ? 'No matching results among the parsed cues. Review the parsing problems above.' : report.diff ? 'No matching changes detected.' : 'No warnings with these thresholds.','hint'));
  else {
    for(const item of items.slice(0,200))root.append(row(item));
    if(items.length>200)root.append(put('p','Showing the first 200 results. The JSON export includes the full report.','hint'));
  }
}
function render() {
  const {current,previous,diff}=report;
  $('results').hidden=false;
  $('mode').textContent=diff ? 'Comparing '+previous.format+' → '+current.format+'. Review suggested matches; cue matching is approximate.' : current.format+' · Current version only. Add a previous version to compare.';
  $('stats').replaceChildren(...(diff ? [
    metric('Previous cues',previous.cues.length),metric('Current cues',current.cues.length),metric('New warnings',diff.newIssueCount),metric('Resolved warnings',diff.fixedIssueCount)
  ]:[metric('Parsed cues',current.cues.length),metric('Warnings',current.warningCount),metric('Parsing problems',current.problems.length)]));
  const problems=$('problems');problems.replaceChildren();
  for(const [name,value] of [['Previous',previous],['Current',current]]) {
    if(!value?.problems.length)continue;
    const block=put('div',null,'problem');block.append(put('strong',name+': '+value.problems.length+' cue blocks need attention. Results may be incomplete.'));
    const list=put('ul',null);
    for(const p of value.problems.slice(0,12))list.append(put('li','Line '+p.line+': '+p.message));
    if(value.problems.length>12)list.append(put('li','See the JSON export for all parsing problems.'));
    block.append(list);problems.append(block);
  }
  $('filter').value='all';$('filtered').hidden=!diff;renderRows();
  $('results-title').focus();
}
function run() {
  error();
  stale();
  try {
    const currentText=$('after').value, baselineText=$('before').value;
    if(!currentText.trim())throw Error('Add a current subtitle file or try the example.');
    verifyText(currentText);verifyText(baselineText);
    const limits=readLimits(), current=inspect(currentText,limits),
      previous=baselineText.trim()?inspect(baselineText,limits):null;
    if(current.cues.length>maxCues||previous?.cues.length>maxCues)throw Error('Use files with up to 4,000 cues.');
    if(!current.cues.length){
      const p=current.problems[0];
      throw Error(p?'No valid current cues. Line '+p.line+': '+p.message:'No valid current cues. Check the SRT or WebVTT format.');
    }
    const diff=previous?.cues.length?compare(previous,current):null;
    report={version:'0.1.0',thresholds:limits,current,previous,diff};render();
  } catch(e) {error(e.message);}
}
$('run').addEventListener('click',run);
$('filter').addEventListener('change',renderRows);
$('demo').addEventListener('click',()=>{
  loadSequence.before++;loadSequence.after++;
  $('before').value=sampleBaseline;$('after').value=sampleRevision;
  $('beforeName').textContent='screening-room-before.srt';$('afterName').textContent='screening-room-current.vtt';
  for(const k of Object.keys(defaults))$(k).value=defaults[k];
  run();
});
$('clear').addEventListener('click',()=>{
  for(const target of ['before','after']){loadSequence[target]++;$(target).value='';$(target+'Name').textContent='';}
  error();stale();$('after').focus();
});
$('export').addEventListener('click',()=>{
  if(!report)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='cuetidy-review.json';document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
});

