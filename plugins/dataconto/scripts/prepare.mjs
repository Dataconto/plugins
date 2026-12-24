#!/usr/bin/env node
/**
 * Dataconto Prepare: writes a page that asks what git can't answer about your projects, and saves your answers as a
 * summary you send yourself when you apply to an AI company.
 *
 * - Changes no project file. The page and the summary are new files on your computer.
 * - Makes no network requests. The page loads nothing and sends nothing.
 * - Prints one path. Project names stay in the page.
 *
 * Usage: node prepare.mjs [--add <folder>]... [--home <folder>] [--out <page.html>] [--fresh]
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { check, readArgs, readCache } from "./check.mjs";
import { SITE, page } from "./page.mjs";

const WEEK = 7 * 864e5;

const BODY = `
<p class="brand">Dataconto Prepare</p>
<div id="form">
<h1>Get your projects ready to show</h1>
<p class="mut">AI companies ask these before they look at code. Git answered the rest.</p>
<label class="q" id="lp">Which projects will you show?</label>
<div id="pick" role="group" aria-labelledby="lp"></div>
<label class="q" id="lo">Who owns them?</label>
<div class="opts" id="owner" role="radiogroup" aria-labelledby="lo"></div>
<div id="cards"></div>
<div class="res">
<h2>Your summary</h2>
<ul class="sm" style="margin:0 0 14px;padding-left:20px"><li>One page about each project, with its dates, people and size</li><li>Your answers on ownership</li><li>What it leaves out</li></ul>
<button class="btn" id="save" type="button">Save my summary</button> <button class="link sm" id="copy" type="button" style="margin-left:12px">Copy it as text</button>
<p class="sm" id="need" role="status" style="margin:12px 0 0"></p>
<p class="sm" style="margin:12px 0 0">Your projects stay as they are.</p>
</div>
</div>
<div id="done" hidden>
<h1 id="donehead" tabindex="-1">Summary saved</h1>
<p>It's saved on this computer. You send it to each company yourself when you apply.</p>
<p><button class="link" id="back" type="button">Change my answers</button></p>
</div>
`;

// Runs in the browser. DATA and the helpers come from page.mjs.
const SCRIPT = String.raw`
const P=DATA.projects.filter((p)=>p.measured),KEY="dataconto-prepare";
const S=Object.assign({owner:"",picked:{},a:{}},load(KEY)||{});
const Q=[
 {id:"does",t:"What does it do?",ph:"Booking and reminders for small clinics"},
 {id:"public",t:"Was any of it ever public?",o:["No","Yes","Not sure"]},
 {id:"wrote",t:"Who wrote it?",ph:"4 employees and 2 contractors"},
 {id:"rights",t:"",o:["Yes","No","Not sure"]},
 {id:"ai",t:"How much did AI tools write?",o:["None","Small edits","About half","Most of it"]},
];
const rightsQ=()=>"Did everyone sign their rights over to "+(S.owner==="company"?"the company":"you")+"?";
const ans=(p)=>S.a[p.folder]||(S.a[p.folder]={});
const big=(n)=>n>=1e6?(n/1e6).toFixed(1).replace(/\.0$/,"")+" million":num(n);
const facts=(p)=>p.commits?(p.firstYear?"Since "+p.firstYear+". ":"")+pl(p.commits,"commit")+" by "+ppl(Math.max(1,p.people))+". "+p.before+"% from before 2025.":"No commit history.";
const note=(id,v)=>id==="rights"&&(v==="No"||v==="Not sure")?'<p class="sm" style="margin-top:8px"><span class="tag w">Not confirmed</span> A company will ask for it in writing. <a href="'+DATA.site+'/guides/who-owns-your-company-code" target="_blank" rel="noopener">Read who owns your company\'s code</a></p>':id==="public"&&v==="Yes"?'<p class="sm" style="margin-top:8px">Most AI labs license only code that was never public.</p>':id==="ai"&&v==="Most of it"?'<p class="sm" style="margin-top:8px">AI labs want code written by people.</p>':"";
function draw(){
  $("pick").innerHTML=P.map((p,i)=>'<div class="pr" style="grid-template-columns:auto minmax(0,1fr);align-items:start"><input type="checkbox" id="p'+i+'" data-p="'+i+'"'+(S.picked[p.folder]?" checked":"")+' style="width:20px;height:20px;margin-top:3px"><label for="p'+i+'"><span class="name">'+esc(p.name)+'</span><span class="sm mut" style="display:block">'+facts(p)+"</span></label></div>").join("");
  $("owner").innerHTML=[["me","Me"],["company","My company"]].map(([v,l])=>'<label><input type="radio" name="owner" value="'+v+'"'+(S.owner===v?" checked":"")+"> "+l+"</label>").join("");
  $("cards").innerHTML=P.map((p,i)=>{
    if(!S.picked[p.folder])return"";
    const a=ans(p);
    return'<div class="card"><h2>'+esc(p.name)+"</h2>"+Q.map((q)=>{
      const id=q.id+"-"+i,t=q.id==="rights"?rightsQ():q.t;
      if(!q.o)return'<label class="q" for="'+id+'">'+t+'</label><input type="text" id="'+id+'" data-q="'+q.id+'" data-p="'+i+'" maxlength="300" placeholder="'+q.ph+'" value="'+esc(a[q.id]||"")+'">';
      return'<label class="q" id="l'+id+'">'+t+'</label><div class="opts" role="radiogroup" aria-labelledby="l'+id+'">'+q.o.map((o)=>'<label><input type="radio" name="'+id+'" data-q="'+q.id+'" data-p="'+i+'" value="'+o+'"'+(a[q.id]===o?" checked":"")+"> "+o+"</label>").join("")+'</div><div id="n'+id+'">'+note(q.id,a[q.id])+"</div>";
    }).join("")+"</div>";
  }).join("");
}
const chosen=()=>P.filter((p)=>S.picked[p.folder]);
const OWNER={me:"Me",company:"My company"};
const LEFT="This summary leaves out the code, file names, commit messages and people's names. It was made on the owner's computer with Dataconto Prepare, from the project's commit history and the owner's answers. Nobody has checked the answers.";
function rows(p){
  const a=ans(p),v=(k)=>a[k]||"Not answered";
  const r=[["What it does",v("does")]];
  if(p.commits){
    r.push(["First commit",p.firstYear||"Unknown"],["Latest commit",p.lastYear||"Unknown"],["Commits",num(p.commits)+" ("+p.before+"% from before 2025, "+p.ai+"% name an AI tool)"],["People with commits",num(Math.max(1,p.people))]);
  }else r.push(["Commit history","None"]);
  r.push(["Size",big(p.source)+" tokens of code"+(p.history?" and "+big(p.history)+" tokens of commit history":"")],["Owner",OWNER[S.owner]||"Not answered"],["Ever public",v("public")],["Who wrote it",v("wrote")],["Rights signed over to the owner",v("rights")+(a.rights==="Yes"?"":" (not confirmed)")],["Written by AI tools",v("ai")]);
  return r;
}
const asText=()=>chosen().map((p)=>p.name+"\n"+rows(p).map(([k,v])=>k+": "+v).join("\n")).join("\n\n")+"\n\n"+LEFT+"\n";
const asHtml=()=>'<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Project summary</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 18px;color:#0f1e4a}h1{font-size:26px;margin:0 0 12px}section{break-after:page;margin-bottom:48px}table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;padding:8px 14px 8px 0;border-bottom:1px solid #cfdbdc}th{width:38%;font-weight:600}p{color:#4c5a78;font-size:14px}</style></head><body>'+chosen().map((p)=>"<section><h1>"+esc(p.name)+"</h1><table>"+rows(p).map(([k,v])=>"<tr><th>"+k+"</th><td>"+esc(v)+"</td></tr>").join("")+"</table></section>").join("")+"<p>"+esc(LEFT)+"</p></body></html>";
function ready(){
  const msg=!chosen().length?"Pick a project first.":!S.owner?"Choose who owns them first.":"";
  $("need").textContent=msg;
  if(msg)(document.querySelector(chosen().length?"#owner input":"#pick input")||$("save")).focus();
  return!msg;
}
document.addEventListener("change",(e)=>{
  const d=e.target.dataset;
  if(e.target.name==="owner"){S.owner=e.target.value;save(KEY,S);draw();document.querySelector('#owner input:checked').focus();return}
  if(d.p===undefined)return;
  const p=P[d.p];
  if(!d.q){S.picked[p.folder]=e.target.checked;save(KEY,S);draw();$(e.target.id).focus();return}
  ans(p)[d.q]=e.target.value;save(KEY,S);
  const n=$("n"+d.q+"-"+d.p);if(n)n.innerHTML=note(d.q,e.target.value);
});
document.addEventListener("input",(e)=>{const d=e.target.dataset;if(d.q&&e.target.type==="text"){ans(P[d.p])[d.q]=e.target.value;save(KEY,S)}});
$("save").addEventListener("click",()=>{
  if(!ready())return;
  const a=document.createElement("a");
  a.href="data:text/html;charset=utf-8,"+encodeURIComponent(asHtml());
  a.download="dataconto-summary.html";
  document.body.append(a);a.click();a.remove();
  $("form").hidden=true;$("done").hidden=false;$("donehead").focus();scrollTo(0,0);
});
$("copy").addEventListener("click",(e)=>{if(ready())copy(e.target,asText())});
$("back").addEventListener("click",()=>{$("done").hidden=true;$("form").hidden=false;$("save").focus()});
draw();
`;

export function prepareHtml(projects) {
  return page({ title: "Dataconto Prepare", body: BODY, script: SCRIPT, data: { site: SITE, projects } });
}

const isRun = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
if (isRun) {
  const argv = process.argv.slice(2);
  const args = readArgs(argv);
  const out = argv.includes("--out") ? args.out : path.join(os.homedir(), "dataconto-prepare.html");
  const cached = readCache(args.home);
  const usable = cached && !args.added.length && !argv.includes("--fresh") && Date.now() - cached.checkedAt < WEEK;
  const result = usable ? cached : await check(args, (i, n) => process.stderr.write(`Measuring project ${i} of ${n}\n`));
  const projects = result.projects.filter((p) => p.measured);
  if (projects.length) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, prepareHtml(projects));
  }
  console.log(JSON.stringify({ projects: projects.length, page: projects.length ? out : null }, null, 2));
}
