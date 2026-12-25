/** What the report and the Prepare page share: the page shell, its styles and a few helpers that run in the browser. */

export const SITE = "https://dataconto.com";

const STYLE = `
:root{color-scheme:light dark;--bg:#f5f9f8;--card:#fff;--ink:#0f1e4a;--mut:#4c5a78;--line:#cfdbdc;--code:#0b6b59;--on:#fff;--wash:#ddf3ec;--blue:#2957cf;--bw:#e6eeff;--fix:#7a4e0c;--fw:#f6e8cd}
@media(prefers-color-scheme:dark){:root{--bg:#0b1220;--card:#121b2e;--ink:#e8eef8;--mut:#9aa8c2;--line:#22304a;--code:#4fd1b5;--on:#06211c;--wash:#163233;--blue:#7aa2ff;--bw:#1c2b4d;--fix:#f1c878;--fw:#3a2d14}}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 "Hanken Grotesk",system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:860px;margin:auto;padding:28px 18px 64px}
.brand{font:600 13px ui-monospace,"IBM Plex Mono",Consolas,monospace;color:var(--code);margin:0 0 22px}
h1{font-size:clamp(25px,4vw,34px);line-height:1.12;font-weight:800;margin:0 0 10px;text-wrap:balance}
h2{font-size:20px;line-height:1.25;margin:0 0 6px}
h1:focus{outline:none}
p{margin:0 0 12px}.mut{color:var(--mut)}.sm{font-size:14px}
a{color:inherit;text-underline-offset:4px}
.pr{display:grid;grid-template-columns:minmax(0,1fr) 220px 92px;gap:6px 16px;padding:16px 0;border-top:1px solid var(--line)}
.pr p{margin:3px 0 0}.amt{text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
.name{font-weight:700;overflow-wrap:anywhere}
select,input[type=text],textarea{font:16px inherit;font-family:inherit;min-height:44px;width:100%;border:1px solid var(--line);border-radius:7px;background:var(--card);color:var(--ink);padding:8px 10px}
label.q{display:block;font-weight:600;margin:16px 0 6px}
.tag{display:inline-block;padding:1px 9px;border-radius:20px;font-size:14px;font-weight:600;background:var(--wash);color:var(--code);white-space:nowrap}
.tag.w{background:var(--fw);color:var(--fix)}.tag.x{background:var(--card);color:var(--mut);border:1px solid var(--line)}
.res{background:var(--wash);border-radius:10px;padding:18px;margin-top:18px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:18px;margin-top:16px}
.fld{border:1px solid var(--line);border-radius:7px;padding:9px 12px;margin:6px 0 12px;background:var(--card);overflow-wrap:anywhere}
.btn{display:inline-flex;align-items:center;min-height:44px;padding:9px 18px;border-radius:7px;border:0;background:var(--code);color:var(--on);font:600 16px inherit;font-family:inherit;cursor:pointer;text-decoration:none}
.link{background:none;border:0;padding:0;font:inherit;color:inherit;text-decoration:underline;text-underline-offset:4px;cursor:pointer}
.chk{display:flex;align-items:center;gap:8px;min-height:44px;cursor:pointer}.chk input{width:18px;height:18px;flex:none}
.opts{display:flex;flex-wrap:wrap;gap:8px}
.opts label{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:8px 12px;border:1px solid var(--line);border-radius:8px;background:var(--card);cursor:pointer}
.opts label:has(:checked){border-color:var(--code)}
code,.cmd{font:14px/1.6 ui-monospace,"IBM Plex Mono",Consolas,monospace}
.cmd{display:block;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 12px;overflow-wrap:anywhere;margin:0 0 12px}
:focus-visible{outline:3px solid var(--blue);outline-offset:2px}
[hidden]{display:none!important}
@media(max-width:640px){.pr{grid-template-columns:minmax(0,1fr) 92px}.pr>div:first-child{grid-column:1/-1}}
@media print{.noprint{display:none!important}body{background:#fff}}
`;

/** Runs in the browser, on both pages. */
const HELPERS = `
const $=(i)=>document.getElementById(i);
const esc=(s)=>String(s).replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const num=(n)=>Math.round(n).toLocaleString("en-US");
const usd=(n)=>n<1?"under $1":"$"+num(n);
const pl=(n,w)=>num(n)+" "+w+(n===1?"":"s");
const ppl=(n)=>n===1?"1 person":num(n)+" people";
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const load=(k)=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
const copy=async(b,text)=>{const was=b.textContent;try{await navigator.clipboard.writeText(text);b.textContent="Copied"}catch{b.textContent="Select the text and copy it"}setTimeout(()=>{b.textContent=was},1600)};
`;

/** A whole page that loads nothing from anywhere. `data` reaches the script as DATA. */
export function page({ title, body, script, data }) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, "");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<meta name="robots" content="noindex"><title>${title}</title>
<style>${STYLE}</style></head><body><main>
${body}
</main>
<script type="application/json" id="data">${json}</script>
<script>{
const DATA=JSON.parse(document.getElementById("data").textContent);
${HELPERS}
${script}
}</script></body></html>
`;
}
