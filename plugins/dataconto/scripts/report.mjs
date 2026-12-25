/** The Check report: one file on your computer, opened in your browser. It loads nothing and sends nothing. */
import { RATE_HISTORY, RATE_SOURCE } from "./count.mjs";
import { SITE, page } from "./page.mjs";

const BODY = `
<p class="brand">Dataconto Check</p>
<h1 id="head" tabindex="-1"></h1>
<p class="mut" id="sub"></p>
<div id="rows"></div>
<div id="next"></div>
<p class="sm mut" style="margin-top:26px">The estimate uses Pangea's published rates of $${RATE_SOURCE} per million tokens of code and $${RATE_HISTORY} per million tokens of commit history.</p>
<p class="sm mut">To add a project that isn't listed, run <code>/dataconto:check</code> again and name its folder.</p>
`;

// Runs in the browser. DATA and the helpers come from page.mjs.
const SCRIPT = String.raw`
const P=DATA.projects.slice().sort((a,b)=>worth(b)-worth(a));
const O={unsure:"Not sure",company:"My company's",own:"Mine",client:"A client's or employer's",other:"Someone else's"};
const KEY="dataconto-check-owners";
const own=load(KEY)||{};
const PUB="dataconto-check-public";
const pub=load(PUB)||{};
const owner=(p)=>O[own[p.folder]]?own[p.folder]:"unsure";
function worth(p){return p.source/1e6*DATA.rates.source+p.history/1e6*DATA.rates.history}
function judge(p){
  const o=owner(p);
  if(o==="unsure")return["","x","Choose an owner to see if it fits."];
  if(o==="client"||o==="other")return["Not yours to license","x","Only the owner can agree to license it."];
  if(pub[p.folder])return["Unlikely fit","x","AI labs license code that was never public."];
  if(!p.measured)return["","x","This project couldn't be measured."];
  if(p.ai>50)return["Unlikely fit","x","Most commits name an AI tool. AI labs want code written by people."];
  if(!p.commits)return["Unclear fit","w","This estimate covers the code. The project has no commit history."];
  if(p.before>50)return["Possible fit","","Most of it was written before 2025, which AI labs prefer."];
  return["Unclear fit","w","Most of it is from 2025 or later, so you'd be asked how it was built."];
}
const fits=(p)=>["Possible fit","Unclear fit"].includes(judge(p)[0]);
const sum=(list,f)=>list.reduce((n,p)=>n+f(p),0);
function numbers(list){
  const commits=sum(list,(p)=>p.commits),years=list.map((p)=>p.firstYear).filter(Boolean);
  return{projects:list.length,first:years.length?Math.min(...years):0,commits,before:commits?Math.round(sum(list,(p)=>p.commits*p.before)/commits):0,people:Math.max(0,...list.map((p)=>p.people)),estimate:Math.round(sum(list,worth))};
}
function sentence(n,withEstimate){
  const s=[pl(n.projects,"project")+"."];
  if(n.first)s.push("First commit in "+n.first+".");
  if(n.commits)s.push(pl(n.commits,"commit")+(withEstimate?", "+n.before+"% from before 2025.":"."));
  if(n.people)s.push("Up to "+ppl(n.people)+" on one project.");
  if(withEstimate)s.push("Estimate: "+usd(n.estimate)+".");
  return s.join(" ");
}
const query=(o)=>Object.entries(o).filter(([,v])=>v).map(([k,v])=>k+"="+encodeURIComponent(v)).join("&");
function draw(focus){
  const g=P.filter(fits),left=P.filter((p)=>owner(p)==="unsure").length;
  const theirs=P.filter((p)=>owner(p)==="client"),notMine=P.every((p)=>["client","other"].includes(owner(p)));
  const total=sum(g,worth);
  $("head").textContent=g.length?(g.length===1?"1 project":g.length+" projects")+" could earn "+(total<1?"":"about ")+usd(total):left?"We found "+pl(P.length,"project")+" on this computer":notMine?"Only the owner can license these projects":"None of these projects is likely to fit today";
  $("sub").textContent=g.length?"Estimated at Pangea's published rates for code and commit history. The company that licenses it sets the final price.":left?"Choose who owns each one to see what it could earn.":notMine&&theirs.length?"Send them the totals, and they can see which AI companies fit.":"";
  $("sub").hidden=!$("sub").textContent;
  $("rows").innerHTML=P.map((p,i)=>{
    const j=judge(p);
    const facts=p.commits?(p.firstYear?"Since "+p.firstYear+". ":"")+pl(p.commits,"commit")+" by "+ppl(Math.max(1,p.people))+".":"No commit history.";
    return '<div class="pr"><div><span class="name">'+esc(p.name)+"</span> "+(j[0]?'<span class="tag '+j[1]+'">'+j[0]+"</span>":"")+'<p class="sm mut">'+facts+'</p><p class="sm">'+j[2]+'</p></div><div><select id="o'+i+'" data-i="'+i+'" aria-label="Who owns '+esc(p.name)+'?">'+Object.entries(O).map(([k,v])=>'<option value="'+k+'"'+(k===owner(p)?" selected":"")+">"+v+"</option>").join("")+'</select><label class="chk sm"><input type="checkbox" data-pub="'+i+'" id="b'+i+'"'+(pub[p.folder]?" checked":"")+'> It was public at some point</label></div><div class="amt">'+(fits(p)?usd(worth(p)):"")+"</div></div>";
  }).join("");
  let next="";
  if(g.length){
    const n=numbers(g),company=g.some((p)=>owner(p)==="company");
    // A company can be running or closed, and git can't tell, so the form asks.
    const url=DATA.site+"/sell?owns=private_code"+(company?"":"&status=individual")+"#"+query({check:1,...n});
    next='<div class="res"><h2>See which AI companies fit</h2><p class="sm">These numbers go into our form. You can remove them before you send it.</p><div class="fld sm">'+sentence(n,true)+'</div><a class="btn" href="'+url+'" target="_blank" rel="noopener">Open the form on dataconto.com</a></div>';
  }else if(!left&&notMine&&theirs.length){
    const n=numbers(theirs);
    const url=DATA.site+"/sell?owns=private_code#"+query({check:"owner",projects:n.projects,first:n.first,commits:n.commits,people:n.people});
    next='<div class="res"><h2>Send the owner the totals</h2><div class="fld sm">'+sentence(n,false)+'</div><p class="sm">The link carries these numbers, and anyone who has it can read them. We receive them when the owner sends the form.</p><span class="cmd" id="ownerlink">'+esc(url)+'</span><button class="btn" id="copylink" type="button">Copy the link for the owner</button></div>';
  }else if(!left&&!notMine){
    next='<div class="res"><h2>Check your older projects</h2><p class="sm" style="margin:0">AI labs look for older code written by people.</p></div>';
  }
  $("next").innerHTML=next;
  if(focus)($(focus)||$("head")).focus();
}
document.addEventListener("change",(e)=>{
  const b=e.target.dataset.pub;
  if(b!==undefined){pub[P[b].folder]=e.target.checked;save(PUB,pub);draw(e.target.id);return}
  const i=e.target.dataset.i;
  if(i===undefined)return;
  own[P[i].folder]=e.target.value;save(KEY,own);draw(e.target.id);
});
document.addEventListener("click",(e)=>{if(e.target.id==="copylink")copy(e.target,$("ownerlink").textContent)});
draw();
`;

/** `projects` come from projects.mjs: name, folder and counts. No code, file name or commit message is in them. */
export function reportHtml(projects) {
  return page({
    title: "Your Dataconto Check report",
    body: BODY,
    script: SCRIPT,
    data: { site: SITE, rates: { source: RATE_SOURCE, history: RATE_HISTORY }, projects },
  });
}
