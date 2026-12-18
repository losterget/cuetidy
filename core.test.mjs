import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, defaults, formatted, inspect, parseSubtitles, sampleBaseline, sampleRevision, timecode, visible } from './core.mjs';
test('parses UTF-8 BOM, CRLF and SubRip comma timestamps',()=>{
 const r=parseSubtitles('\uFEFF1\r\n00:00:00,800 --> 00:00:02,100\r\nПривет!\r\n');
 assert.equal(r.format,'SRT');
 assert.deepEqual(r.cues,[{index:1,id:'1',line:2,start:800,end:2100,text:'Привет!'}]);
});
test('parses VTT identifiers, notes, settings and short times',()=>{
 const r=parseSubtitles('WEBVTT Example\nKind: captions\n\nNOTE skip this block\nInternal note\n\nA\n00:01.250 --> 00:02.500 align:start\nBreakfast');
 assert.equal(r.format,'VTT');
 assert.equal(r.cues[0].start,1250);
 assert.equal(r.cues[0].id,'A');
 assert.equal(r.cues[0].line,8);
});
test('does not silently consume a second cue with missing separator',()=>{
 const r=parseSubtitles('1\n00:00:01,000 --> 00:00:02,000\nOne\n2\n00:00:02,000 --> 00:00:03,000\nTwo');
 assert.equal(r.cues.length,0);
 assert.equal(r.problems[0].code,'missing-separator');
});
test('reports malformed cue and recovers at next block',()=>{
 const r=parseSubtitles('bad\n00:99:00,000 --> 00:00:02,000\nOne\n\n2\n00:00:02,000 --> 00:00:03,000\nTwo');
 assert.equal(r.cues.length,1);
 assert.equal(r.problems[0].line,1);
 assert.equal(r.problems[0].code,'invalid-timestamp');
});
test('rejects invalid timecode fields and formats hour rollover',()=>{
 assert.equal(timecode('00:01:99.000'),null);
 assert.equal(timecode('99:59.999'),null);
 assert.equal(formatted(3600102),'01:00:00.102');
});
test('hides formatting tags and counts a joined emoji as one grapheme',()=>{
 assert.equal(visible('<v Narrator><i>Fish &amp; chips</i>'),'Fish & chips');
 const r=inspect('1\n00:00:00,000 --> 00:00:01,000\n👩‍🔬',{...defaults,line:1,cps:1});
 assert.equal(r.warningCount,0);
});
test('flags nested overlaps and decreasing file-order starts',()=>{
 const r=inspect('1\n00:00:00,000 --> 00:00:10,000\nLong\n\n2\n00:00:05,000 --> 00:00:06,000\nLater\n\n3\n00:00:01,000 --> 00:00:02,000\nEarlier');
 assert.ok(r.findings[2].some(x=>x.code==='overlap'));
 assert.ok(r.findings[3].some(x=>x.code==='overlap'));
 assert.ok(r.findings[3].some(x=>x.code==='out-of-order'));
});
test('flags negative duration; does not calculate invalid speed',()=>{
 const r=inspect('1\n00:00:03,000 --> 00:00:02,000\nReversed');
 assert.deepEqual(r.findings[1].map(x=>x.code),['invalid-duration']);
});
test('demo highlights two modified cues, one addition and three new warnings',()=>{
 const result=compare(inspect(sampleBaseline),inspect(sampleRevision));
 assert.deepEqual(result.changes.map(x=>x.kind),['modified','modified','added']);
 assert.equal(result.newIssueCount,3);
 assert.equal(result.changes[0].timingChanged,true);
 assert.equal(result.changes[1].textChanged,true);
});
test('identical inputs have no diff; removed cue is not treated as an issue fix',()=>{
 const a=inspect(sampleBaseline);
 assert.equal(compare(a,a).changes.length,0);
 const b=inspect(sampleBaseline.split('\n\n')[0]);
 assert.deepEqual(compare(a,b).changes.map(c=>c.kind),['removed','removed']);
 assert.equal(compare(a,b).fixedIssueCount,0);
});
test('comparison flags resolved warnings without misclassifying unchanged text',()=>{
 const quick=inspect('1\n00:00:00,000 --> 00:00:00,300\nThis ran much too fast.');
 const slow=inspect('1\n00:00:00,000 --> 00:00:03,000\nThis ran much too fast.');
 const delta=compare(quick,slow);
 assert.equal(delta.newIssueCount,0);assert.equal(delta.fixedIssueCount,2);
 assert.equal(delta.changes[0].textChanged,false);assert.equal(delta.changes[0].timingChanged,true);
});
